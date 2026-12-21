import assert from 'node:assert/strict';
import test from 'node:test';

import { foldText, isUnspaced, queryTokens, tokenize } from '../src/search/normalize.ts';
import {
  PENDING_PAGE_HASH,
  SEARCH_INDEX_VERSION,
  assembleIndex,
  hashString,
  inkHash,
  isIndexComplete,
  pageContentHash,
  parseIndex,
  planReindex,
  serializeIndex,
} from '../src/search/indexModel.ts';
import {
  allowedEdits,
  editDistanceWithin,
  findInNote,
  findInPage,
  preparePage,
  prepareIndex,
  snippetFor,
  tokenMatches,
} from '../src/search/match.ts';
import { mergeResults, rankResults, searchNote, titleMatches } from '../src/search/librarySearch.ts';

const word = (text, x, y, source = 'pdf', extra = {}) => ({ text, x, y, width: text.length * 10, height: 20, source, ...extra });
const line = (text, y, source = 'pdf', extra = {}) => {
  let x = 0;
  return text.split(' ').map(part => {
    const next = word(part, x, y, source, extra);
    x += next.width + 10;
    return next;
  });
};

test('folding ignores case, diacritics and compatibility forms', () => {
  assert.equal(foldText('Résumé'), 'resume');
  assert.equal(foldText('RESUME'), 'resume');
  assert.equal(foldText('ｒｅｓｕｍｅ'), 'resume');
  assert.equal(foldText('Straße'), 'strasse');
  assert.equal(foldText('Ærø Łódź'), 'aero lodz');
  assert.equal(foldText('ﬁnal'), 'final');
  assert.equal(foldText('Ñandú'), 'nandu');
  // Voiced kana stay distinct; half-width kana fold to full width.
  assert.equal(foldText('が'), 'が');
  assert.notEqual(foldText('が'), foldText('か'));
  assert.equal(foldText('ｶﾞ'), 'ガ');
  assert.equal(foldText('한국어'), '한국어');
});

test('tokenizing keeps source offsets and splits on punctuation', () => {
  assert.deepEqual(tokenize('Hello, wörld! x2'), [
    { text: 'hello', start: 0, end: 5 },
    { text: 'world', start: 7, end: 12 },
    { text: 'x2', start: 14, end: 16 },
  ]);
  assert.deepEqual(tokenize('  ...  '), []);
  // Combining marks stay inside the word they follow.
  assert.deepEqual(tokenize('cafe\u0301 au'), [
    { text: 'cafe', start: 0, end: 5 },
    { text: 'au', start: 6, end: 8 },
  ]);
});

test('unspaced scripts yield one token per character', () => {
  assert.deepEqual(queryTokens('微积分'), ['微', '积', '分']);
  assert.deepEqual(queryTokens('ひらがなabc'), ['ひ', 'ら', 'が', 'な', 'abc']);
  assert.equal(isUnspaced('漢'), true);
  assert.equal(isUnspaced('a'), false);
  // Korean uses spaces between words, so Hangul words stay whole.
  assert.deepEqual(queryTokens('미분 방정식'), ['미분', '방정식']);
});

test('queries without letters or digits have no tokens', () => {
  assert.deepEqual(queryTokens(''), []);
  assert.deepEqual(queryTokens('  -- ?? '), []);
});

test('index round-trips through its compact form', () => {
  const index = {
    version: SEARCH_INDEX_VERSION,
    noteId: 'note-1',
    recognizer: 'vision-1:en-US',
    noteUpdatedAt: '2026-12-01T00:00:00.000Z',
    pages: [
      { pageId: 'p1', hash: 'h1', words: [word('Integral', 10.04, 20.06, 'ink'), word('box', 1, 2, 'text', { group: 'tb1' })] },
      { pageId: 'p2', hash: 'h2', words: [] },
    ],
  };
  const parsed = parseIndex(serializeIndex(index), 'note-1');
  assert.deepEqual(parsed.pages[0].words[0], { text: 'Integral', x: 10, y: 20.1, width: 80, height: 20, source: 'ink' });
  assert.equal(parsed.pages[0].words[1].group, 'tb1');
  assert.equal(parsed.pages[1].words.length, 0);
  assert.equal(parsed.recognizer, 'vision-1:en-US');
});

test('corrupt, foreign or outdated indexes are rejected so they rebuild', () => {
  const good = serializeIndex({ version: SEARCH_INDEX_VERSION, noteId: 'n', recognizer: 'r', noteUpdatedAt: '',
    pages: [{ pageId: 'p', hash: 'h', words: [word('a', 0, 0)] }] });
  assert.ok(parseIndex(good, 'n'));
  assert.equal(parseIndex(good, 'other'), null);
  assert.equal(parseIndex(good.slice(0, good.length - 3), 'n'), null);
  assert.equal(parseIndex('', 'n'), null);
  assert.equal(parseIndex('null', 'n'), null);
  assert.equal(parseIndex('[]', 'n'), null);
  const raw = JSON.parse(good);
  const mutate = change => JSON.stringify(change(structuredClone(raw)));
  assert.equal(parseIndex(mutate(value => ({ ...value, v: SEARCH_INDEX_VERSION + 1 })), 'n'), null);
  assert.equal(parseIndex(mutate(value => { value.pages[0].words[0][1] = 'x'; return value; }), 'n'), null);
  assert.equal(parseIndex(mutate(value => { value.pages[0].words[0][5] = 'z'; return value; }), 'n'), null);
  assert.equal(parseIndex(mutate(value => { value.pages[0].words[0][3] = -1; return value; }), 'n'), null);
  assert.equal(parseIndex(mutate(value => { value.pages[0].words[0][0] = ''; return value; }), 'n'), null);
  assert.equal(parseIndex(mutate(value => { value.pages.push(value.pages[0]); return value; }), 'n'), null);
  assert.equal(parseIndex(mutate(value => { delete value.pages[0].hash; return value; }), 'n'), null);
  assert.equal(parseIndex(mutate(value => { value.recognizer = 3; return value; }), 'n'), null);
});

test('page content hashes change only with searchable content', () => {
  const page = { inkHashes: [inkHash('prev'), inkHash('stroke-data'), inkHash('')], pdfPage: 'doc.pdf#2',
    textBoxes: [{ id: 't', content: 'hello', x: 1, y: 2 }], pageWidth: 820, pageHeight: 1061 };
  const base = pageContentHash(page);
  assert.equal(pageContentHash({ ...page }), base);
  assert.notEqual(pageContentHash({ ...page, inkHashes: [inkHash('prev'), inkHash('stroke-datb'), inkHash('')] }), base);
  // Ink crossing in from a neighbouring page changes this page too.
  assert.notEqual(pageContentHash({ ...page, inkHashes: [inkHash('prev2'), inkHash('stroke-data'), inkHash('')] }), base);
  assert.notEqual(pageContentHash({ ...page, pdfPage: 'doc.pdf#3' }), base);
  assert.notEqual(pageContentHash({ ...page, textBoxes: [{ ...page.textBoxes[0], content: 'hellp' }] }), base);
  assert.notEqual(pageContentHash({ ...page, textBoxes: [{ ...page.textBoxes[0], x: 9 }] }), base);
  assert.notEqual(pageContentHash({ ...page, pageWidth: 595 }), base);
  // Empty text boxes do not affect what can be found.
  assert.equal(pageContentHash({ ...page, textBoxes: [...page.textBoxes, { id: 'e', content: '', x: 0, y: 0 }] }), base);
  assert.notEqual(inkHash('abc'), inkHash('abd'));
  assert.equal(inkHash(undefined), inkHash(''));
  assert.notEqual(hashString('abc'), hashString('abc', 1));
});

test('incremental reindex recognizes only changed and new pages', () => {
  const existing = { version: SEARCH_INDEX_VERSION, noteId: 'n', recognizer: 'r', noteUpdatedAt: '', pages: [
    { pageId: 'a', hash: '1', words: [word('alpha', 0, 0)] },
    { pageId: 'b', hash: '2', words: [word('beta', 0, 0)] },
    { pageId: 'gone', hash: '3', words: [] },
  ] };
  const plan = planReindex(existing, [
    { pageId: 'a', hash: '1' },
    { pageId: 'b', hash: '2-changed' },
    { pageId: 'c', hash: '4' },
  ], 'r');
  assert.deepEqual([...plan.reuse.keys()], ['a']);
  assert.deepEqual(plan.pending.map(page => page.pageId), ['b', 'c']);

  const rebuilt = planReindex(existing, [{ pageId: 'a', hash: '1' }], 'other-recognizer');
  assert.equal(rebuilt.reuse.size, 0);
  assert.deepEqual(rebuilt.pending.map(page => page.pageId), ['a']);
  assert.equal(planReindex(null, [{ pageId: 'a', hash: '1' }], 'r').pending.length, 1);
  // A page still pending from an interrupted run is recognized again.
  const interrupted = { ...existing, pages: [{ pageId: 'a', hash: PENDING_PAGE_HASH, words: [] }] };
  assert.equal(planReindex(interrupted, [{ pageId: 'a', hash: '1' }], 'r').pending.length, 1);
});

test('a page moved to Trash leaves the index, and comes back when restored', () => {
  const index = { version: SEARCH_INDEX_VERSION, noteId: 'n', recognizer: 'r', noteUpdatedAt: '1', pages: [
    { pageId: 'a', hash: '1', words: [word('alpha', 0, 0)] },
    { pageId: 'b', hash: '2', words: [word('beta', 0, 0)] },
    { pageId: 'c', hash: '3', words: [word('gamma', 0, 0)] },
  ] };
  // Trash takes b out of the body; the next run lists only a and c.
  const trashed = planReindex(index, [{ pageId: 'a', hash: '1' }, { pageId: 'c', hash: '3' }], 'r');
  assert.deepEqual(trashed.pending, []);
  const afterTrash = assembleIndex('n', 'r', '2', ['a', 'c'], trashed.reuse);
  assert.deepEqual(afterTrash.pages.map(page => page.pageId), ['a', 'c'], 'gamma is now on page 2');
  assert.equal(isIndexComplete(afterTrash), true);
  // Restoring b puts it back between them; only b is recognized again.
  const restored = planReindex(afterTrash,
    [{ pageId: 'a', hash: '1' }, { pageId: 'b', hash: '2' }, { pageId: 'c', hash: '3' }], 'r');
  assert.deepEqual(restored.pending.map(page => page.pageId), ['b']);
  assert.deepEqual([...restored.reuse.keys()], ['a', 'c']);
  const pendingRestore = assembleIndex('n', 'r', '3', ['a', 'b', 'c'], restored.reuse);
  assert.deepEqual(pendingRestore.pages.map(page => page.pageId), ['a', 'b', 'c'], 'gamma is back on page 3');
  assert.equal(isIndexComplete(pendingRestore), false, 'the restored page is indexed before the note counts as complete');
});

test('assembled indexes follow page order and mark unrecognized pages', () => {
  const entries = new Map([['b', { pageId: 'b', hash: '2', words: [word('beta', 0, 0)] }]]);
  const index = assembleIndex('n', 'r', 'u', ['a', 'b'], entries);
  assert.deepEqual(index.pages.map(page => [page.pageId, page.hash]), [['a', PENDING_PAGE_HASH], ['b', '2']]);
  assert.equal(isIndexComplete(index), false);
  entries.set('a', { pageId: 'a', hash: '1', words: [] });
  assert.equal(isIndexComplete(assembleIndex('n', 'r', 'u', ['a', 'b'], entries)), true);
});

test('edit distance respects its limit', () => {
  assert.equal(editDistanceWithin('integral', 'integral', 0), true);
  assert.equal(editDistanceWithin('integral', 'intergal', 2), true);
  assert.equal(editDistanceWithin('integral', 'intergal', 1), false);
  assert.equal(editDistanceWithin('abc', 'abcdef', 2), false);
  assert.equal(editDistanceWithin('', 'ab', 2), true);
  assert.equal(allowedEdits(3), 0);
  assert.equal(allowedEdits(4), 1);
  assert.equal(allowedEdits(8), 2);
});

test('only handwriting tolerates recognition errors', () => {
  assert.equal(tokenMatches('derivatlve', 'derivative', false, 'ink'), true);
  assert.equal(tokenMatches('derivatlve', 'derivative', false, 'pdf'), false);
  assert.equal(tokenMatches('cat', 'cut', false, 'ink'), false);
  // The last query token matches a prefix while the user types.
  assert.equal(tokenMatches('derivative', 'deriv', true, 'pdf'), true);
  assert.equal(tokenMatches('derivative', 'deriv', false, 'pdf'), false);
  assert.equal(tokenMatches('dorivative', 'deriv', true, 'ink'), true);
});

test('multi-word phrases match consecutive words in reading order', () => {
  const page = preparePage('p', [...line('The chain rule applies', 100), ...line('chain rule again', 40)]);
  const hits = findInPage(page, 0, queryTokens('Chain Rule'));
  assert.equal(hits.length, 2);
  // Sorted top to bottom, even though the second line was recognized first.
  assert.equal(hits[0].boxes[0].y, 40);
  assert.deepEqual(hits[1].wordIndexes, [1, 2]);
  assert.equal(hits[1].boxes.length, 2);
  assert.deepEqual(findInPage(page, 0, queryTokens('rule chain')), []);
  assert.deepEqual(findInPage(page, 0, []), []);
});

test('phrases never span sources or text boxes', () => {
  const page = preparePage('p', [
    word('chain', 0, 0, 'text', { group: 'a' }),
    word('rule', 60, 0, 'text', { group: 'b' }),
    word('chain', 0, 50, 'ink'),
    word('rule', 60, 50, 'pdf'),
    word('chain', 0, 90, 'text', { group: 'c' }),
    word('rule', 60, 90, 'text', { group: 'c' }),
  ]);
  const hits = findInPage(page, 3, queryTokens('chain rule'));
  assert.equal(hits.length, 1);
  assert.equal(hits[0].source, 'text');
  assert.equal(hits[0].pageIndex, 3);
  assert.deepEqual(hits[0].wordIndexes, [4, 5]);
});

test('punctuation and CJK tokens get proportional boxes inside a word', () => {
  const page = preparePage('p', [{ text: '微积分学', x: 100, y: 10, width: 80, height: 20, source: 'pdf' }]);
  const [hit] = findInPage(page, 0, queryTokens('积分'));
  assert.deepEqual(hit.boxes.map(box => [box.x, box.width]), [[120, 20], [140, 20]]);
  const punctuated = preparePage('p', [{ text: '(limit)', x: 0, y: 0, width: 70, height: 20, source: 'pdf' }]);
  const [inner] = findInPage(punctuated, 0, queryTokens('limit'));
  assert.ok(Math.abs(inner.boxes[0].x - 10) < 1e-9);
  assert.ok(Math.abs(inner.boxes[0].width - 50) < 1e-9);
});

test('note search walks pages in document order and skips unindexed ones', () => {
  const index = { version: SEARCH_INDEX_VERSION, noteId: 'n', recognizer: 'r', noteUpdatedAt: '', pages: [
    { pageId: 'a', hash: '1', words: line('nothing here', 0) },
    { pageId: 'b', hash: '2', words: line('found it found', 0) },
  ] };
  const hits = findInNote(prepareIndex(index), ['a', 'missing', 'b'], queryTokens('found'));
  assert.deepEqual(hits.map(hit => [hit.pageId, hit.pageIndex, hit.wordIndexes[0]]), [['b', 2, 0], ['b', 2, 2]]);
});

test('snippets show neighbouring words from the same source', () => {
  const page = preparePage('p', [
    ...line('one two three four five six seven eight nine', 0),
    word('box', 0, 50, 'text', { group: 'x' }),
  ]);
  const [hit] = findInPage(page, 0, queryTokens('eight'));
  assert.deepEqual(snippetFor(page, hit, 3), { before: 'five six seven', match: 'eight', after: 'nine' });
  const cjk = preparePage('p', ['微', '积', '分'].map((text, index) => word(text, index * 10, 0)));
  const [cjkHit] = findInPage(cjk, 0, queryTokens('积'));
  assert.deepEqual(snippetFor(cjk, cjkHit), { before: '微', match: '积', after: '分' });
});

test('library results rank title matches, then hit counts, then recency', () => {
  const notes = [
    { id: 'none', title: 'Math', pages: [preparePage('p', line('algebra', 0))] },
    { id: 'tie', title: 'Biology', pages: [preparePage('p', line('energy', 0))] },
    { id: 'new', title: 'Chemistry', pages: [preparePage('p', line('energy', 0))] },
    { id: 'old', title: 'Physics', pages: [preparePage('p', line('energy energy', 0))] },
    { id: 'title', title: 'Energy notes', pages: null },
  ];
  // Newest first, as the library lists them.
  const recency = new Map(notes.map((note, position) => [note.id, position]));
  const tokens = queryTokens('énergy');
  const results = rankResults(notes.map(note => searchNote(note, tokens)).filter(Boolean), recency);
  assert.deepEqual(results.map(result => result.noteId), ['title', 'old', 'tie', 'new']);
  assert.equal(results[0].titleMatches, true);
  assert.equal(results[0].pages.length, 0);
  assert.equal(results[1].totalHits, 2);
  assert.deepEqual(results[1].pages[0].snippet, { before: '', match: 'energy', after: 'energy' });
  assert.equal(searchNote(notes[0], tokens), null);
  assert.equal(titleMatches('Energy Notes', ['notes', 'energy']), true);
  assert.equal(titleMatches('Energy', ['notes']), false);

  // A re-indexed note replaces only its own result and is ranked again.
  const reindexed = searchNote({ id: 'new', title: 'Chemistry',
    pages: [preparePage('p', line('energy energy energy', 0))] }, tokens);
  const merged = mergeResults(results, new Map([['new', reindexed], ['old', null], ['none', null]]), recency);
  assert.deepEqual(merged.map(result => result.noteId), ['title', 'new', 'tie']);
});
