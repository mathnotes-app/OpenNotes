import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as pageSize from '../src/utils/pageSize.ts';

const source = ts.transpileModule(
  readFileSync(new URL('../src/services/pdfStorage.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

function setup() {
  const files = [];
  const counted = [];
  const picker = { getDocumentAsync: async options => {
    assert.equal(options.copyToCacheDirectory, false);
    assert.equal(options.multiple, true);
    return { assets: [{ name: 'Marked plan.pdf', uri: 'file:///tmp/Files/plan.pdf' }] };
  } };
  const native = {
    copySecurityScopedFileToTmp: async () => 'file:///tmp/pdf-import/external.pdf',
    getPageCount: async uri => { counted.push(uri); return 50; },
  };
  const modules = {
    'react-native': { Platform: { OS: 'ios' } },
    'expo-document-picker': picker,
    'expo-file-system/legacy': {
      documentDirectory: 'file:///Documents/',
      getInfoAsync: async () => ({ exists: true }),
      copyAsync: async ({ from, to }) => files.push([from, to]),
      deleteAsync: async uri => files.push(['remove', uri]),
    },
    '../utils/pageSize': pageSize,
    './pdfUtilsModule': { PDFUtilsModule: native },
    '../notebookTools/importDocument': { asPdf: async asset => asset.uri, importTypes: ['application/pdf'] },
  };
  const exports = {};
  vm.runInNewContext(source, { exports, require: key => modules[key], setTimeout, clearTimeout, __DEV__: false });
  return { ...exports, files, counted, native, picker };
}

test('iOS picker copies once, counts only the saved PDF and creates valid empty ink for every page', async () => {
  const h = setup();
  const [document] = await h.pickImportDocuments();
  const result = await h.importPickedDocument('plan', document);
  assert.deepEqual(result.pageSize, pageSize.LEGACY_PAGE_SIZE);
  assert.equal(result.name, 'Marked plan.pdf');
  assert.deepEqual(h.files, [['file:///tmp/Files/plan.pdf', 'file:///Documents/pdfs/plan.pdf']]);
  assert.deepEqual(h.counted, [result.uri]);
  const { pages } = h.createPdfNotebookData(result.pageCount);
  assert.equal(pages.length, 50);
  pages.forEach((page, index) => {
    assert.equal(page.pdfPageNumber, index + 1);
    assert.deepEqual(JSON.parse(page.data), { pages: {} });
  });
});

test('canceling selection performs no file work', async () => {
  const h = setup();
  h.picker.getDocumentAsync = async () => ({ canceled: true });
  assert.equal(await h.pickImportDocuments(), null);
  assert.equal(h.files.length, 0);
});

test('an unreadable or locked document cannot silently become a one-page note', async () => {
  const h = setup();
  const [document] = await h.pickImportDocuments();
  h.native.getPageCount = async () => { throw Error('locked'); };
  await assert.rejects(h.importPickedDocument('locked', document), /locked/);
  h.native.getPageCount = async () => 0;
  await assert.rejects(h.importPickedDocument('invalid', document), /Invalid PDF/);
});

test('Open In cleans only the temporary scoped copy when inspection fails', async () => {
  const h = setup();
  h.native.getPageCount = async () => { throw Error('invalid'); };
  await assert.rejects(h.importPdfFromUri('plan', 'file:///other/original.pdf'), /invalid/);
  assert.deepEqual(h.files, [
    ['file:///tmp/pdf-import/external.pdf', 'file:///Documents/pdfs/plan.pdf'],
    ['remove', 'file:///tmp/pdf-import/external.pdf'],
  ]);
});
