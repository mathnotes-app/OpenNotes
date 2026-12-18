import assert from 'node:assert/strict';
import test from 'node:test';
import { pageSelection } from '../src/utils/pageSelection.ts';
import { hexToHsv, hsvToHex } from '../src/utils/inkColor.ts';

test('selects unique pages in document order and rejects invalid ranges', () => {
  assert.deepEqual(pageSelection(' 7, 1, 3 – 5, 4-5 ', 7), [0, 2, 3, 4, 6]);
  for (const input of ['', '1,', '3-2', '0', '3.5', '1-999999999', '1, -1', '4 5']) {
    assert.equal(pageSelection(input, 7), null);
  }
});

test('color wheel preserves presets, gray, black, and custom RGB colors', () => {
  for (const color of ['#000000', '#FFFFFF', '#AAAAAA', '#111113', '#FFE066', '#125DC3', '#FF0099']) {
    assert.equal(hsvToHex(hexToHsv(color)), color);
  }
  assert.equal(hsvToHex({ h: 2, s: 1, v: 1 }), '#00FF00');
  assert.equal(hsvToHex({ h: 4, s: 1, v: 0.5 }), '#000080');
});

import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as folderTree from '../src/services/folderTree.ts';

function imagePickerHarness() {
  const source = ts.transpileModule(
    readFileSync(new URL('../src/services/imageInsertStorage.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const exports = {};
  const copies = [];
  const fs = {
    documentDirectory: 'file:///Documents/',
    getInfoAsync: async () => ({ exists: false }),
    makeDirectoryAsync: async () => {},
    copyAsync: async ({ from, to }) => copies.push([from, to]),
  };
  const picker = {
    UIImagePickerPresentationStyle: { OVER_FULL_SCREEN: 'overFullScreen' },
    UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
    requestCameraPermissionsAsync: async () => ({ granted: true }),
    launchCameraAsync: async () => ({ assets: [{ uri: 'file:///camera.jpg', width: 0, height: 0 }] }),
    launchImageLibraryAsync: async () => ({ assets: [{ uri: 'file:///photos.png', width: 640, height: 480 }] }),
  };
  const modules = {
    'expo-file-system/legacy': fs,
    'expo-image-picker': picker,
    '../utils/id': { imageId: () => 'photo' },
    '../utils/appDocumentUri': { IMAGES_SUBDIR: 'images/' },
  };
  vm.runInNewContext(source, { exports, require: key => modules[key], __DEV__: false });
  return { ...exports, picker, copies, fs };
}

test('camera and library picks persist under the note with nonzero dimensions', async () => {
  const h = imagePickerHarness();
  const camera = await h.pickFromCamera('n1');
  const library = await h.pickFromLibrary('n2');
  assert.deepEqual(h.copies, [
    ['file:///camera.jpg', 'file:///Documents/images/n1/photo.jpg'],
    ['file:///photos.png', 'file:///Documents/images/n2/photo.png'],
  ]);
  assert.ok(camera.width > 0 && camera.height > 0);
  assert.equal(library.width, 640);
  assert.equal(library.height, 480);
});

test('only cancellation returns null, while permission and file failures surface', async () => {
  const h = imagePickerHarness();
  h.picker.launchImageLibraryAsync = async () => ({ canceled: true });
  assert.equal(await h.pickFromLibrary('n1'), null);
  h.fs.copyAsync = async () => { throw new Error('Storage full'); };
  await assert.rejects(h.pickFromCamera('n1'), /Storage full/);
  h.picker.requestCameraPermissionsAsync = async () => ({ granted: false });
  await assert.rejects(h.pickFromCamera('n1'), /camera-access-denied/);
  assert.equal(h.copies.length, 0);
});

test('camera and library present over the live ink canvas, including cancellation', async () => {
  const h = imagePickerHarness();
  const styles = [];
  h.picker.launchCameraAsync = h.picker.launchImageLibraryAsync = async options => {
    styles.push(options.presentationStyle);
    return { canceled: true };
  };
  assert.equal(await h.pickFromCamera('n1'), null);
  assert.equal(await h.pickFromLibrary('n1'), null);
  assert.deepEqual(styles, ['overFullScreen', 'overFullScreen']);
  assert.equal(h.copies.length, 0);
});

function notebookService(name, mocks) {
  const source = ts.transpileModule(
    readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, require: key => mocks[key] });
  return exports;
}

test('imports text literally and passes original PDFs through unchanged', async () => {
  const { asPdf, textDocument } = notebookService('notebookTools/importDocument', {});
  assert.match(textDocument('<script>x&y</script>'), /&lt;script&gt;x&amp;y&lt;\/script&gt;/);
  assert.throws(() => textDocument('binary\0data'));
  assert.throws(() => textDocument('  '));
  assert.equal(await asPdf({ name: 'Plan.PDF', uri: 'file:///plan.pdf' }), 'file:///plan.pdf');
});

test('folder recovery preserves earlier deletions and individual recovery escapes a trashed folder', async () => {
  let catalog = { folders: [{ id: 'f', name: 'Folder', trashedAt: '2' }],
    notes: [{id:'a', folderId:'f', trashedAt:'1'}, {id:'b', folderId:'f', trashedAt:'2'}] };
  const { changeTrash } = notebookService('services/trash', {
    './catalogEnv': { catalogStore: { mutate: fn => { catalog = fn(catalog) ?? catalog; } } },
    './folderTree': folderTree,
  });
  await changeTrash({ id: 'f', folder: true }, false);
  assert.equal(catalog.notes[0].trashedAt, '1');
  assert.equal(catalog.notes[1].trashedAt, undefined);
  catalog.folders[0].trashedAt = '3';
  await changeTrash({ id: 'a', folder: false }, false);
  assert.equal(catalog.notes[0].folderId, null);
  assert.equal(catalog.notes[0].trashedAt, undefined);
});

test('note imports print text and photos locally with size and format limits', async () => {
  const jobs = [];
  const { asPdf } = notebookService('notebookTools/importDocument', {
    'expo-file-system/legacy': {
      getInfoAsync: async uri => ({ exists: true, isDirectory: false, size: uri.includes('large') ? 40 * 1024 * 1024 : 42 }),
      readAsStringAsync: async (uri, options) => options ? (uri.endsWith('.png') ? 'iVBORw0KGgo=' : '/9j/') : '# Plan\n<a href="file">hello</a>',
      EncodingType: { Base64: 'base64' },
    },
    'expo-print': { printToFileAsync: async job => { jobs.push(job); return {uri: 'local.pdf'}; } },
    'react-native': { Image: { getSize: async () => ({width: 300, height: 400}) } },
  });
  for (const name of ['note.txt','note.md','photo.png','photo.jpeg']) {
    assert.equal(await asPdf({ name, uri: name }), 'local.pdf');
  }
  assert.match(jobs[0].html, /# Plan\n&lt;a href=/);
  assert.match(jobs[1].html, /&lt;\/a&gt;/);
  assert.match(jobs[2].html, /data:image\/png;base64,iVBOR/);
  assert.match(jobs[3].html, /data:image\/jpeg;base64,/);
  assert.equal(jobs[3].height, 816);
  await assert.rejects(asPdf({ name: 'large.png', uri: 'large.png' }));
  await assert.rejects(asPdf({ name: 'large.txt', uri: 'large.txt' }));
  await assert.rejects(asPdf({ name: 'private.notebook', uri: 'private.notebook' }));
  assert.equal(jobs.length, 4);
});
