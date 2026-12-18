import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_TABS,
  MAX_NOTE_TABS,
  closeTab,
  neighbourAfterClose,
  openTab,
  parseTabs,
  pruneTabs,
  serializeTabs,
} from '../src/editorTabs/tabsModel.ts';

const ids = state => state.tabs.map(tab => tab.id);

test('opening a note adds its tab after the active tab', () => {
  let state = openTab(EMPTY_TABS, 'a', 1);
  state = openTab(state, 'b', 2, 'a');
  state = openTab(state, 'c', 3, 'a');
  assert.deepEqual(ids(state), ['a', 'c', 'b']);
});

test('reopening an existing tab activates it without reordering', () => {
  let state = openTab(EMPTY_TABS, 'a', 1);
  state = openTab(state, 'b', 2, 'a');
  state = openTab(state, 'a', 5, 'b');
  assert.deepEqual(ids(state), ['a', 'b']);
  assert.equal(state.tabs[0].lastActiveAt, 5);
});

test('a full strip drops the least recently active tab, never the one being opened', () => {
  let state = EMPTY_TABS;
  for (let index = 0; index < MAX_NOTE_TABS; index += 1) state = openTab(state, `n${index}`, index + 10);
  state = openTab(state, 'n0', 100);
  state = openTab(state, 'fresh', 101, 'n0');
  assert.equal(state.tabs.length, MAX_NOTE_TABS);
  assert.ok(ids(state).includes('fresh'));
  assert.ok(ids(state).includes('n0'), 'recently activated tab survives');
  assert.ok(!ids(state).includes('n1'), 'oldest tab is dropped');
  assert.deepEqual(ids(openTab(EMPTY_TABS, 'only', 1, null, 1)), ['only']);
});

test('closing picks the right neighbour, then the left, then nothing', () => {
  let state = openTab(EMPTY_TABS, 'a', 1);
  state = openTab(state, 'b', 2, 'a');
  state = openTab(state, 'c', 3, 'b');
  assert.equal(neighbourAfterClose(state, 'b'), 'c');
  assert.equal(neighbourAfterClose(state, 'c'), 'b');
  assert.equal(neighbourAfterClose(openTab(EMPTY_TABS, 'x', 1), 'x'), null);
  assert.equal(neighbourAfterClose(state, 'missing'), null);
  assert.deepEqual(ids(closeTab(state, 'b')), ['a', 'c']);
  assert.equal(closeTab(state, 'missing'), state);
});

test('pruning drops deleted and trashed notes but keeps the open note', () => {
  let state = openTab(EMPTY_TABS, 'live', 1);
  state = openTab(state, 'trashed', 2);
  state = openTab(state, 'just-created', 3);
  const pruned = pruneTabs(state, new Set(['live']), 'just-created');
  assert.deepEqual(ids(pruned), ['live', 'just-created']);
  assert.equal(pruneTabs(pruned, new Set(['live', 'just-created'])), pruned, 'unchanged state is reused');
});

test('tabs survive a serialize and parse round trip', () => {
  let state = openTab(EMPTY_TABS, 'a', 1);
  state = openTab(state, 'b', 2, 'a');
  assert.deepEqual(parseTabs(serializeTabs(state)), state);
});

test('parsing rejects corrupt, foreign-version and duplicate entries', () => {
  assert.deepEqual(parseTabs(null), EMPTY_TABS);
  assert.deepEqual(parseTabs('{not json'), EMPTY_TABS);
  assert.deepEqual(parseTabs(JSON.stringify({ version: 99, tabs: [{ id: 'a' }] })), EMPTY_TABS);
  assert.deepEqual(parseTabs(JSON.stringify([1, 2])), EMPTY_TABS);
  const parsed = parseTabs(JSON.stringify({
    version: 1,
    tabs: [{ id: 'a', lastActiveAt: 3 }, { id: 'a', lastActiveAt: 4 }, { id: '' }, null, { id: 7 }, { id: 'b', lastActiveAt: 'x' }],
  }));
  assert.deepEqual(parsed, { tabs: [{ id: 'a', lastActiveAt: 3 }, { id: 'b', lastActiveAt: 0 }] });
  const many = { version: 1, tabs: Array.from({ length: MAX_NOTE_TABS + 5 }, (_, index) => ({ id: `n${index}`, lastActiveAt: index })) };
  assert.equal(parseTabs(JSON.stringify(many)).tabs.length, MAX_NOTE_TABS);
});

test('parsing drops stored ids that are not note ids', () => {
  const parsed = parseTabs(JSON.stringify({
    version: 1,
    tabs: [{ id: '../../Documents/notes-catalog', lastActiveAt: 1 }, { id: 'note/../x', lastActiveAt: 2 }, { id: 'x'.repeat(121), lastActiveAt: 3 }, { id: 'note-17-abc_D', lastActiveAt: 4 }],
  }));
  assert.deepEqual(parsed, { tabs: [{ id: 'note-17-abc_D', lastActiveAt: 4 }] });
});
