import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { indexAssetsByPage } from '../src/utils/continuousAssets.ts';
import { buildPdfHtml } from '../src/services/pdfExportHtml.ts';
import { overlayLayerBoundaries } from '../src/utils/visualLayerOrder.ts';
import * as paperSpacing from '../src/utils/paperSpacing.ts';
import * as pageSizeModule from '../src/utils/pageSize.ts';
import * as nativeRasterPdf from '../src/services/nativeRasterPdf.ts';

const LETTER_GEOMETRY = {
  layout: pageSizeModule.pageLayout(pageSizeModule.LEGACY_PAGE_SIZE),
  sheet: { width: pageSizeModule.LEGACY_PAGE_SIZE.widthPt, height: pageSizeModule.LEGACY_PAGE_SIZE.heightPt },
};

const source = ts.transpileModule(
  readFileSync(new URL('../src/services/exportService.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const printablePagesSource = ts.transpileModule(
  readFileSync(new URL('../src/services/printablePages.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

/** printablePages.ts reading files through the harness's file system. */
function printablePages(fileSystem) {
  const exports = {};
  vm.runInNewContext(printablePagesSource, { exports, Error, require(name) {
    if (name === 'expo-file-system/legacy') return fileSystem;
    throw new Error('Unexpected import: ' + name);
  } });
  return exports;
}

/** The Android native PDF writer, recording the pages it is given. */
function rasterWriter({ failOnPage } = {}) {
  const sessions = [];
  return {
    sessions,
    async beginRasterPdf() {
      sessions.push({ pages: [], finished: false, cancelled: false });
      return 'pdf-' + sessions.length;
    },
    async addRasterPdfPage(id, page) {
      const session = sessions[Number(id.slice(4)) - 1];
      if (failOnPage === session.pages.length) throw new Error('Not enough memory to draw a PDF page');
      session.pages.push(structuredClone(page));
    },
    async finishRasterPdf(id) {
      sessions[Number(id.slice(4)) - 1].finished = true;
      return 'file:///cache/pdf-raster/' + id + '.pdf';
    },
    async cancelRasterPdf(id) {
      sessions[Number(id.slice(4)) - 1].cancelled = true;
    },
  };
}

function notebook(pages) {
  return {
    version: '1.0',
    pages: pages.map((page, index) => ({
      id: 'page-' + (index + 1),
      title: 'Page ' + (index + 1),
      data: '{"pages":{}}',
      rotation: 0,
      pageType: 'plain',
      ...page,
    })),
  };
}

function harness(files = {}, { mergePdfFiles, preparePdfForRendering, vectorExport, shareNotebookPdf, exportBookPages, project, pdfPageSizes, platform = 'ios', rasterPdf } = {}) {
  const pageSizeReads = [];
  const printCalls = [];
  const batchCalls = [];
  const projectionCalls = [];
  const fileReads = [];
  const deletedFiles = [];
  const mergeCalls = [];
  const exports = {};
  const fileSystem = {
    EncodingType: { Base64: 'base64' },
    async readAsStringAsync(uri) {
      fileReads.push(uri);
      if (!(uri in files)) throw new Error('File not found');
      return files[uri];
    },
    async deleteAsync(uri) {
      deletedFiles.push(uri);
    },
  };
  const print = {
    async printToFileAsync(options) {
      printCalls.push(options);
      return { uri: 'file:///export-' + printCalls.length + '.pdf' };
    },
  };
  const mobileInk = {
    supportsVectorPdfExport: () => !!vectorExport,
    async projectDocumentPages(payloads, height, indices) {
      projectionCalls.push({ payloads, height, indices });
      return project ? project(indices) : indices.map(index => 'projected-' + index);
    },
    async splitProjectedPageByLayers(payload, boundaries) {
      return Array.from({ length: boundaries.length + 1 }, (_, index) =>
        JSON.stringify({ pages: { 0: payload + '-layer-' + index } }));
    },
    async batchExportPages(...args) {
      batchCalls.push(args);
      return args[0].map((_, index) => 'data:image/png;base64,' + (index + 1));
    },
  };
  vm.runInNewContext(source, {
    exports,
    Error,
    __DEV__: false,
    require(name) {
      if (name === 'expo-file-system/legacy') return fileSystem;
      if (name === 'expo-print') return print;
      if (name === 'expo-sharing') {
        return { isAvailableAsync: async () => false };
      }
      if (name === 'react-native') return { PixelRatio: { get: () => 2 }, Platform: { OS: platform } };
      if (name === './pdfUtilsModule') {
        return {
          resolvePdfRenderUri: async uri => uri ? preparePdfForRendering?.(uri) ?? uri : undefined,
          PDFUtilsModule: mergePdfFiles === null
            ? {}
            : {
                shareNotebookPdf, exportBookPages, ...rasterPdf,
                getPageSizes: async (uri) => {
                  pageSizeReads.push(uri);
                  return pdfPageSizes ?? Array.from({ length: 20 }, () => ({ width: 612, height: 792 }));
                },
                mergePdfFiles: async (uris) => {
                  mergeCalls.push(uris);
                  return mergePdfFiles ? mergePdfFiles(uris) : 'file:///merged.pdf';
                },
              },
        };
      }
      if (name === '@mathnotes/mobile-ink') return mobileInk;
      if (name === '../utils/continuousAssets') return { indexAssetsByPage };
      if (name === '../utils/visualLayerOrder') return { overlayLayerBoundaries };
      if (name === '../utils/paperSpacing') return paperSpacing;
      if (name === './vectorNotebookExport') return { exportVectorNotebook: vectorExport };
      if (name === '../utils/pageSize') return pageSizeModule;
      if (name === './nativeRasterPdf') return nativeRasterPdf;
      if (name === './printablePages') return printablePages(fileSystem);
      if (name === './pdfExportHtml') {
        return {
          buildPdfHtml,
        };
      }
      throw new Error('Unexpected import: ' + name);
    },
  });
  return {
    exportNotebookAsPdf: exports.exportNotebookAsPdf,
    renderNotebookPdf: exports.renderNotebookPdf,
    printCalls,
    batchCalls,
    projectionCalls,
    fileReads,
    deletedFiles,
    mergeCalls,
    pageSizeReads,
  };
}

test('exports the note paper spacing while keeping PDF backgrounds intact', async () => {
  const h = harness();
  const data = notebook([{pageType: undefined}, {pageType: 'pdf'}]);
  const result = await h.exportNotebookAsPdf({ data, filename: 'paper', backgroundType: 'lined', lineSpacing: 'narrow' });
  assert.equal(result.ok, true);
  assert.deepEqual(Array.from(h.batchCalls[0][1]), ['lined-narrow', 'pdf']);
});

test('exports each page on its own paper with the note spacing, in order', async () => {
  const h = harness();
  const a4 = pageSizeModule.PAPER_SIZES.a4;
  const data = notebook([{ pageType: undefined }, { pageType: undefined, paperType: 'plain' }, { pageType: undefined, paperType: 'lined' }]);

  const result = await h.exportNotebookAsPdf({
    data, filename: 'mixed', backgroundType: 'grid', gridSpacing: '5mm', lineSpacing: 'compact', pageSize: a4,
  });

  assert.equal(result.ok, true);
  assert.deepEqual(Array.from(h.batchCalls[0][1]), ['grid-42', 'plain', 'lined-compact']);
});

test('vector export draws each page on its own paper, and a grid note without a square size as before', async () => {
  const { exports, output } = vectorHarness();
  const data = notebook([{ pageType: undefined }, { pageType: undefined, paperType: 'dotted' }, { pageType: 'pdf', pdfPageNumber: 1 }]);

  await exports.exportVectorNotebook(data, 'file:///a.pdf', { backgroundType: 'pdf', gridSpacing: '5mm', pageSize: pageSizeModule.PAPER_SIZES.a4 }, 2, [0, 1, 2]);
  await exports.exportVectorNotebook(notebook([{ pageType: undefined }]), undefined, { backgroundType: 'grid' }, 2, [0]);

  assert.deepEqual(output.map(page => page.paper), ['plain', 'dotted-42', undefined, 'grid']);
});

test('does not apply an imported PDF background to a subsequently added blank page', async () => {
  const h = harness();
  const data = notebook([{pageType: 'pdf'}, {pageType: undefined}]);
  const result = await h.exportNotebookAsPdf({ data, filename: 'mixed', backgroundType: 'pdf', pdfBackgroundUri: 'file:///note.pdf' });
  assert.equal(result.ok, true);
  assert.deepEqual(Array.from(h.batchCalls[0][1]), ['pdf', 'plain']);
});

test('PDF export renders the prepared annotated copy and keeps the source page index', async () => {
  const h = harness({}, {preparePdfForRendering: async () => 'file:///prepared.pdf'});
  const data = notebook([{pageType: 'pdf', pdfPageNumber: 3}]);
  const result = await h.exportNotebookAsPdf({ data, filename: 'plan', backgroundType: 'pdf', pdfBackgroundUri: 'file:///plan.pdf' });
  assert.equal(result.ok, true);
  assert.equal(h.batchCalls[0][5], 'file:///prepared.pdf');
  assert.equal(h.batchCalls[0][6][0], 2);
});

test('a three-page PDF includes a photo and typed text on their original page', async () => {
  const photo = 'file:///notes/photo.jpg';
  const h = harness({ [photo]: 'cGhvdG8=' });
  const data = notebook([
    {},
    {
      insertedElements: [{
        id: 'photo',
        type: 'image',
        x: 40,
        y: 70,
        width: 250,
        height: 150,
        rotation: 15,
        zIndex: 2,
        cropRect: { x: 0.1, y: 0.2, width: 0.5, height: 0.5 },
        sourceUri: photo,
      }],
      textBoxes: [{
        id: 'caption',
        x: 45,
        y: 240,
        width: 300,
        height: 100,
        content: 'Photo <one> & two',
        color: '#123456',
        fontSize: 18,
      }],
    },
    {},
  ]);

  const result = await h.exportNotebookAsPdf({ data, filename: 'three-page' });
  assert.equal(result.ok, true);
  assert.equal(h.batchCalls.length, 2);
  assert.equal(h.batchCalls[0][0].length, 3);
  assert.equal(h.batchCalls[0][0][1], '{"pages":{}}');
  assert.equal(h.batchCalls[1][0].length, 3);
  assert.ok(Array.from(h.batchCalls[1][1]).every(value => value === 'pdf'));
  assert.equal(h.batchCalls[1][5], undefined);
  assert.deepEqual(h.fileReads, [photo]);
  assert.equal(h.printCalls.length, 1);
  const { html, width, height } = h.printCalls[0];
  assert.equal(width, 612);
  assert.equal(height, 792);
  assert.equal((html.match(/<section class="page">/g) ?? []).length, 3);
  const sections = html.split('<section class="page">');
  assert.doesNotMatch(sections[1], /data:image\/jpeg/);
  assert.match(sections[2], /data:image\/jpeg;base64,cGhvdG8=/);
  assert.match(sections[2], /transform:rotate\(15deg\)/);
  assert.match(sections[2], /left:-50px;top:-60px;width:500px;height:300px/);
  assert.match(sections[2], /Photo &lt;one&gt; &amp; two/);
  assert.ok(sections[2].indexOf('class="raster ink"') < sections[2].indexOf('class="inserted-image"'));
  assert.ok(sections[2].lastIndexOf('class="raster ink"') > sections[2].indexOf('class="inserted-image"'));
  assert.doesNotMatch(sections[3], /data:image\/jpeg/);
});

test('export fails before printing when a saved photo cannot be read', async () => {
  const h = harness();
  const data = notebook([{
    insertedElements: [{
      id: 'missing',
      type: 'image',
      x: 0,
      y: 0,
      sourceUri: 'file:///notes/missing.png',
    }],
  }]);
  const result = await h.exportNotebookAsPdf({ data, filename: 'missing-photo' });
  assert.equal(result.ok, false);
  assert.match(result.error, /File not found/);
  assert.equal(h.printCalls.length, 0);
});

test('PDF layers preserve ink and text between images in creation order', async () => {
  const h = harness({ 'file:///first.png': 'Zmlyc3Q=', 'file:///second.png': 'c2Vjb25k' });
  const data = notebook([{
    insertedElements: [
      { id: 'a', type: 'image', sourceUri: 'file:///first.png', x: 10, y: 10, layerOrder: 5 },
      { id: 'b', type: 'image', sourceUri: 'file:///second.png', x: 10, y: 10, layerOrder: 10 },
    ],
    textBoxes: [{ id: 'text', x: 10, y: 10, width: 200, content: 'middle text', color: '#000000', layerOrder: 7 }],
  }]);
  assert.equal((await h.exportNotebookAsPdf({ data, filename: 'layers' })).ok, true);
  const html = h.printCalls[0].html;
  const ink = [...html.matchAll(/class="raster ink"/g)].map(match => match.index);
  const first = html.indexOf('data:image/png;base64,Zmlyc3Q=');
  const text = html.indexOf('middle text');
  const second = html.indexOf('data:image/png;base64,c2Vjb25k');
  assert.equal(ink.length, 4);
  assert.ok(ink[0] < first && first < ink[1] && ink[1] < text && text < ink[2] &&
    ink[2] < second && second < ink[3]);
});

test('page HTML preserves a uniform scale and escapes typed text', () => {
  const html = buildPdfHtml([{
    rasterUri: 'data:image/png;base64,QQ==',
    images: [],
    textBoxes: [{
      id: 'text',
      x: 20,
      y: 30,
      width: 200,
      height: 100,
      content: '<script>alert("x")</script>',
      color: '#000000',
    }],
  }], LETTER_GEOMETRY);
  assert.match(html, /transform:scale\(0\.995\d+/);
  assert.match(html, /@page\{size:8\.5in 11in;margin:0\}/);
  assert.match(html, /width:8\.5in;height:11in/);
  assert.match(html, /object-fit:contain/);
  assert.doesNotMatch(html, /object-fit:fill/);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /page-break-after:always/);
});

test('a long notebook prints in bounded passes that are merged into one PDF', async () => {
  const h = harness();
  const data = notebook(Array.from({ length: 20 }, () => ({})));

  const result = await h.exportNotebookAsPdf({ data, filename: 'long' });

  assert.equal(result.ok, true);
  assert.equal(result.uri, 'file:///merged.pdf');
  assert.deepEqual(
    h.printCalls.map(({ html }) => (html.match(/<section class="page">/g) ?? []).length),
    [8, 8, 4],
  );
  assert.ok(h.batchCalls.every((call) => call[0].length <= 8));
  assert.deepEqual(h.mergeCalls.map((uris) => [...uris]), [['file:///export-1.pdf', 'file:///export-2.pdf', 'file:///export-3.pdf']]);
  assert.deepEqual(h.deletedFiles.sort(), ['file:///export-1.pdf', 'file:///export-2.pdf', 'file:///export-3.pdf']);
});

test('a notebook that fits one pass is printed once and never merged', async () => {
  const h = harness();

  const result = await h.exportNotebookAsPdf({ data: notebook([{}, {}]), filename: 'short' });

  assert.equal(result.ok, true);
  assert.equal(result.uri, 'file:///export-1.pdf');
  assert.equal(h.mergeCalls.length, 0);
  assert.deepEqual(h.deletedFiles, []);
});

test('a failed merge reports the error and removes the partial pass files', async () => {
  const h = harness({}, {
    mergePdfFiles: async () => {
      throw new Error('Could not read export-2.pdf');
    },
  });

  const result = await h.exportNotebookAsPdf({
    data: notebook(Array.from({ length: 9 }, () => ({}))),
    filename: 'broken',
  });

  assert.equal(result.ok, false);
  assert.match(result.error, /Could not read export-2\.pdf/);
  assert.deepEqual(h.deletedFiles.sort(), ['file:///export-1.pdf', 'file:///export-2.pdf']);
});

test('a long export fails clearly when the native merge is missing', async () => {
  const h = harness({}, { mergePdfFiles: null });

  const result = await h.exportNotebookAsPdf({
    data: notebook(Array.from({ length: 9 }, () => ({}))),
    filename: 'no-merge',
  });

  assert.equal(result.ok, false);
  assert.match(result.error, /PDF merging is unavailable/);
});

test('base64 page rasters are embedded verbatim instead of escaped copies', () => {
  const raster = 'data:image/png;base64,' + 'A'.repeat(64) + '+/=';
  const html = buildPdfHtml([{ rasterUri: raster, images: [], textBoxes: [] }], LETTER_GEOMETRY);

  assert.ok(html.includes('src="' + raster + '"'));
  const unsafe = buildPdfHtml([{ rasterUri: 'file:///a"b.png', images: [], textBoxes: [] }], LETTER_GEOMETRY);
  assert.ok(unsafe.includes('file:///a&quot;b.png'));
});

test('cross-page assets survive the boundary between PDF print passes', async () => {
  const photo = 'file:///notes/crossing.png';
  const h = harness({ [photo]: 'cGhvdG8=' });
  const data = notebook(Array.from({ length: 9 }, () => ({})));
  data.pages[7].insertedElements = [{
    id: 'crossing', type: 'image', sourceUri: photo,
    x: 40, y: 1000, width: 200, height: 200,
  }];
  data.pages[7].textBoxes = [{
    id: 'text', content: 'Across the seam', x: 20, y: 1030,
    width: 200, height: 120, fontSize: 18, color: '#000000',
  }];
  const original = JSON.stringify(data);
  const result = await h.exportNotebookAsPdf({ data, filename: 'crossing' });
  assert.equal(result.ok, true);
  assert.equal(h.printCalls.length, 2);
  assert.match(h.printCalls[0].html, /top:1000px;width:200px/);
  assert.match(h.printCalls[1].html, /top:-61px;width:200px/);
  assert.match(h.printCalls[1].html, /top:-31px;width:200px/);
  assert.match(h.printCalls[1].html, /Across the seam/);
  assert.equal(JSON.stringify(data), original);
});


test('each bounded export batch projects from the entire notebook, ignoring stale previews', async () => {
  const h = harness();
  const data = notebook(Array.from({ length: 9 }, (_, index) => ({
    data: 'owner-' + index, previewUri: 'data:image/png;base64,stale',
  })));
  const result = await h.exportNotebookAsPdf({ data, filename: 'cross-page' });
  assert.equal(result.ok, true);
  assert.equal(h.projectionCalls.length, 2);
  for (const call of h.projectionCalls) {
    assert.equal(call.payloads.length, 9);
    assert.equal(call.height, 2122);
  }
  assert.deepEqual(Array.from(h.projectionCalls[1].indices), [8]);
  assert.deepEqual(Array.from(h.batchCalls[1][0]), ['projected-8']);
});


test('exports through the vector writer with the prepared original PDF', async () => {
  const data = notebook([{ pageType: 'pdf', pdfPageNumber: 1 }]);
  const writes = [];
  const shares = [];
  const h = harness({}, {
    shareNotebookPdf: async (...args) => shares.push(args),
    preparePdfForRendering: () => 'file:///render-copy.pdf',
    vectorExport: async (...args) => {
      writes.push(args);
      return 'file:///vector.pdf';
    },
  });
  const result = await h.exportNotebookAsPdf({
    data, pdfBackgroundUri: 'file:///source.pdf', filename: 'Plans',
  });
  assert.equal(result.uri, 'file:///vector.pdf');
  assert.deepEqual(shares, [['file:///vector.pdf', 'Plans']]);
  assert.deepEqual(writes, [[data, 'file:///render-copy.pdf', { backgroundType: 'plain' }, 2, [0], undefined, undefined]]);
  assert.equal(h.printCalls.length, 0);
  assert.equal(h.batchCalls.length, 0);
});

test('extracts nonconsecutive pages using source indexes and original PDF numbers', async () => {
  const data = notebook([{}, { pageType: 'pdf', pdfPageNumber: 8 }, {}, { pageType: 'pdf', pdfPageNumber: 3 }]);
  const h = harness();
  const result = await h.exportNotebookAsPdf({
    data, pageIndexes: [1, 3], pdfBackgroundUri: 'file:///plans.pdf', filename: 'Plans',
  });
  assert.equal(result.ok, true);
  assert.deepEqual(h.projectionCalls[0].indices, [1, 3]);
  assert.deepEqual(h.batchCalls[0][6], [7, 2]);
  assert.equal(h.projectionCalls[0].payloads.length, 4);
  for (const pageIndexes of [[], [4], [-1], [1.5]]) {
    assert.equal((await h.exportNotebookAsPdf({ data, pageIndexes, filename: 'Plans' })).ok, false);
  }
  assert.equal(h.printCalls.length, 1);
});

function vectorHarness() {
  const projections = [];
  const exports = {};
  const output = [];
  const source = ts.transpileModule(
    readFileSync(new URL('../src/services/vectorNotebookExport.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  vm.runInNewContext(source, {
    exports,
    require(name) {
      if (name === '@mathnotes/mobile-ink') return {
        projectDocumentPages: (payloads, height, indices) => {
          projections.push({ count: payloads.length, indices: [...indices] });
          return indices.map(index => payloads[index]);
        },
        splitProjectedPageByLayers: ink => [ink, 'after'],
        writeVectorPdf: async (_, count, pageAt) => {
          for (let i = 0; i < count; i++) output.push(await pageAt(i));
          return 'file:///selection.pdf';
        },
      };
      if (name === '../utils/continuousAssets') return { indexAssetsByPage };
      if (name === '../utils/visualLayerOrder') return { textLayerOrder: () => 3 };
      if (name === '../utils/paperSpacing') return paperSpacing;
      if (name === '../utils/pageSize') return pageSizeModule;
      throw new Error(name);
    },
  });
  return { exports, output, projections };
}

test('vector extraction keeps the original PDF page, ink and text together', async () => {
  const { exports, output, projections } = vectorHarness();
  const data = notebook([{}, { pageType: 'pdf', pdfPageNumber: 12, data: 'second',
    textBoxes: [{ id: 'box', x: 20, y: 30, width: 100, height: 60, content: 'Measurements' }] },
    {}, { pageType: 'pdf', pdfPageNumber: 2, data: 'fourth' }]);
  await exports.exportVectorNotebook(data, 'file:///plans.pdf', { backgroundType: 'pdf' }, 2, [1, 3]);
  assert.deepEqual(output.map(p => [p.pdfPage, p.layers[0].drawing]), [[12, 'second'], [2, 'fourth']]);
  assert.deepEqual(projections, [{ count: 4, indices: [1, 3] }]);
  assert.equal(output[0].layers[1].text, 'Measurements');
  assert.equal(output[1].layers.length, 1);
});

test('long marked PDFs batch selected ink without reordering pages or dropping seams', async () => {
  const { exports, output, projections } = vectorHarness();
  const pages = Array.from({ length: 150 }, (_, i) => ({
    pageType: 'pdf', pdfPageNumber: i + 1, data: 'stroke-' + i,
  }));
  const indices = pages.map((_, i) => i);
  await exports.exportVectorNotebook(notebook(pages), 'file:///plans.pdf', { backgroundType: 'pdf' }, 2, indices);
  assert.deepEqual(projections.map(p => [p.count, p.indices.length]), [[150, 128], [150, 22]]);
  assert.deepEqual(output.map(p => p.layers[0].drawing), pages.map(p => p.data));
});

test('large ink payloads stay in small batches', async () => {
  const { exports, projections } = vectorHarness();
  const pages = Array.from({ length: 17 }, () => ({}));
  pages[0].data = 'x'.repeat(2 * 1024 * 1024);
  await exports.exportVectorNotebook(notebook(pages), undefined, { backgroundType: 'plain' }, 2, pages.map((_, i) => i));
  assert.deepEqual(projections.map(p => p.indices.length), [8, 8, 1]);
});

test('a failed iOS share returns the error and removes only the temporary export', async () => {
  const h = harness({}, {
    vectorExport: async () => 'file:///Notebook-export.pdf',
    shareNotebookPdf: async () => { throw new Error('Cannot present'); },
  });
  const result = await h.exportNotebookAsPdf({
    data: notebook([{ pageType: 'pdf', pdfPageNumber: 1 }]),
    pdfBackgroundUri: 'file:///original.pdf', filename: 'Plans',
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'Cannot present');
  assert.deepEqual(h.deletedFiles, ['file:///Notebook-export.pdf']);
});

function textbook() {
  return notebook(Array.from({ length: 400 }, (_, i) => ({ pageType: 'pdf', pdfPageNumber: i + 1 })));
}

test('unchanged 400-page book bypasses annotation flattening and the vector renderer', async () => {
  const h = harness({}, {
    preparePdfForRendering: () => assert.fail('flattened entire book'),
    vectorExport: () => assert.fail('rewrote untouched pages'),
    exportBookPages(source, count, edits, replacement) {
      assert.equal(source, 'file:///original.pdf');
      assert.equal(count, 400);
      assert.equal(edits.length, 0);
      assert.equal(replacement, null);
      return 'file:///Notebook-copy.pdf';
    },
  });
  const result = await h.exportNotebookAsPdf({ data: textbook(), pdfBackgroundUri: 'file:///original.pdf' });
  assert.equal(result.uri, 'file:///Notebook-copy.pdf');
  assert.equal(h.projectionCalls.length, 0);
});

test('textbook exports only projected ink and overlapping assets, then cleans both intermediates', async () => {
  const data = textbook();
  data.pages[0].data = 'stroke';
  data.pages[201].textBoxes = [{ content: 'Test', x: 20, y: 1050, height: 60, width: 200 }];
  const calls = [];
  const h = harness({}, {
    project: indices => indices.map(i => i < 2 ? 'ink' : '{"pages":{}}'),
    preparePdfForRendering: () => assert.fail('flattened entire book'),
    vectorExport: async (_, file, paper, density, indices, ink) => {
      assert.equal(file, 'file:///excerpt.pdf');
      assert.deepEqual([...indices], [0, 1, 201, 202]);
      assert.equal(ink[1], 'ink');
      return 'file:///edited.pdf';
    },
    exportBookPages(source, count, edits, replacement) {
      calls.push([source, count, [...edits], replacement]);
      return replacement ? 'file:///Notebook-final.pdf' : 'file:///excerpt.pdf';
    },
  });
  const result = await h.exportNotebookAsPdf({ data, pdfBackgroundUri: 'file:///book.pdf' });
  assert.equal(result.uri, 'file:///Notebook-final.pdf');
  assert.equal(h.projectionCalls.length, 1);
  assert.deepEqual(calls, [null, 'file:///edited.pdf'].map(r => ['file:///book.pdf', 400, [0, 1, 201, 202], r]));
  assert.deepEqual(h.deletedFiles.sort(), ['file:///edited.pdf', 'file:///excerpt.pdf']);
});

test('sparse replacement uses excerpt page numbers and original ink indices', async () => {
  const { exports, output, projections } = vectorHarness();
  const data = textbook();
  const drawings = data.pages.map((_, i) => 'ink-' + i);
  await exports.exportVectorNotebook(data, 'file:///excerpt.pdf', { backgroundType: 'pdf' }, 2, [0, 201, 399], drawings);
  assert.deepEqual(output.map(p => [p.pdfPage, p.layers[0].drawing]), [[1, 'ink-0'], [2, 'ink-201'], [3, 'ink-399']]);
  assert.equal(projections.length, 0);
});

test('edited page order or a partial selection never reattaches the rest of a textbook', async () => {
  const data = textbook();
  const h = harness({}, {
    vectorExport: async () => 'file:///selection.pdf',
    exportBookPages: () => assert.fail('reinserted excluded pages'),
  });
  const options = { data, pdfBackgroundUri: 'file:///original.pdf' };
  assert.equal((await h.exportNotebookAsPdf({ ...options, pageIndexes: [3, 8] })).uri, 'file:///selection.pdf');
  data.pages.splice(6, 1);
  assert.equal((await h.exportNotebookAsPdf(options)).uri, 'file:///selection.pdf');
});

import { ExportProgress } from '../src/services/exportProgress.ts';

test('progress shows real writes and ignores outdated, repeated and out-of-range counts', async () => {
  const job = new ExportProgress(400);
  job.writing('Preparing marked pages', 3);
  const late = job.poll(async () => 3);
  const id = job.writing('Writing the full PDF', 400);
  await late;
  assert.equal(job.step.done, undefined);
  await job.poll(async current => { assert.equal(current, id); return 50; });
  for (const n of [0, 48, 50, 401]) await job.poll(async () => n);
  assert.equal(job.step.done, 50);
  await job.poll(async () => 400);
  assert.equal(job.step.done, 400);
});

test('cancel during native book assembly discards the result and never opens sharing', async () => {
  const progress = new ExportProgress(400);
  const data = textbook();
  data.pages[3].textBoxes = [{ content: 'A', y: 3, x: 3, width: 200, height: 40 }];
  const h = harness({}, {
    vectorExport: async () => 'file:///changes.pdf',
    exportBookPages: async (_, __, ___, edits, job) => {
      assert.equal(job, progress.step.nativeID);
      if (!edits) return 'file:///excerpt.pdf';
      progress.cancelled = true;
      return 'file:///output.pdf';
    },
    shareNotebookPdf: () => assert.fail('cancelled export shared'),
  });
  const result = await h.exportNotebookAsPdf({ data, pdfBackgroundUri: 'file:///source.pdf', progress });
  assert.equal(result.ok, false);
  assert.match(result.error, /cancelled/);
  assert.deepEqual(h.deletedFiles.sort(), ['file:///changes.pdf', 'file:///excerpt.pdf', 'file:///output.pdf']);
});

test('vector page progress counts completed appends and stops on cancellation', async () => {
  const { exports, output } = vectorHarness();
  const progress = new ExportProgress(3);
  const data = notebook([{}, {}, {}]);
  await exports.exportVectorNotebook(data, undefined, { backgroundType: 'plain' }, 2, [0, 1, 2], undefined, progress);
  assert.equal(progress.step.done, 2);
  assert.equal(progress.step.total, 3);
  progress.cancelled = true;
  await assert.rejects(exports.exportVectorNotebook(data, undefined, { backgroundType: 'plain' }, 2, [0, 1, 2], undefined, progress), /cancelled/);
  assert.equal(output.length, 3);
});

test('an A4 note prints on exact A4 sheets with its taller page layout', async () => {
  const h = harness();
  const data = notebook([{}, {}]);
  const a4 = { kind: 'a4', widthPt: 595.28, heightPt: 841.89 };
  const result = await h.exportNotebookAsPdf({ data, filename: 'a4', backgroundType: 'plain', pageSize: a4 });
  assert.equal(result.ok, true);
  assert.equal(h.printCalls.length, 1);
  assert.equal(h.printCalls[0].width, 595.28);
  assert.equal(h.printCalls[0].height, 841.89);
  assert.equal(h.batchCalls[0][2], 1640);
  assert.equal(h.batchCalls[0][3], 2320);
  assert.equal(h.projectionCalls[0].height, 2320);
  assert.match(h.printCalls[0].html, /@page\{size:8\.2678in 11\.6929in;margin:0\}/);
  assert.match(h.printCalls[0].html, /\.content\{position:absolute;width:820px;height:1160px/);
  assert.deepEqual(h.pageSizeReads, []);
});

test('the PDF mirror and library export render an A4 note on A4 sheets without sharing', async () => {
  const h = harness();
  const a4 = { kind: 'a4', widthPt: 595.28, heightPt: 841.89 };
  const uri = await h.renderNotebookPdf({ data: notebook([{}, {}, {}]), backgroundType: 'lined', pageSize: a4 });
  assert.equal(typeof uri, 'string');
  assert.deepEqual(h.printCalls.map(call => [call.width, call.height]), [[595.28, 841.89]]);
  assert.equal(h.projectionCalls[0].height, 2320);
  const letter = harness();
  await letter.renderNotebookPdf({ data: notebook([{}]), backgroundType: 'plain' });
  assert.deepEqual(letter.printCalls.map(call => [call.width, call.height]), [[612, 792]], 'a note without a size stays Letter');
});

test('imported PDF pages keep their own sheet and blank pages use the note paper', async () => {
  const pdfPageSizes = [{ width: 595.28, height: 841.89 }, { width: 842, height: 595 }];
  const h = harness({}, { pdfPageSizes });
  const data = notebook([
    { pageType: 'pdf', pdfPageNumber: 1 }, { pageType: 'pdf', pdfPageNumber: 2 }, { pageType: undefined },
  ]);
  const a4Pdf = { kind: 'pdf', widthPt: 595.28, heightPt: 841.89 };
  const result = await h.exportNotebookAsPdf({
    data, filename: 'mixed', backgroundType: 'pdf', pdfBackgroundUri: 'file:///source.pdf', pageSize: a4Pdf,
  });
  assert.equal(result.ok, true);
  assert.deepEqual(h.pageSizeReads, ['file:///source.pdf']);
  assert.equal(h.printCalls.length, 3);
  assert.deepEqual([h.printCalls[0].width, h.printCalls[0].height], [595.28, 841.89]);
  // A landscape page on a portrait canvas keeps its native width; the sheet grows to hold the canvas.
  assert.equal(h.printCalls[1].width, 842);
  assert.ok(Math.abs(h.printCalls[1].height - 842 * 1160 / 820) < 1e-9);
  assert.deepEqual([h.printCalls[2].width, h.printCalls[2].height], [595.28, 841.89]);
  assert.deepEqual([...h.mergeCalls[0]], ['file:///export-1.pdf', 'file:///export-2.pdf', 'file:///export-3.pdf']);
});

test('a PDF export fails explicitly when the source page sizes cannot be read', async () => {
  const h = harness({}, { pdfPageSizes: [] });
  const data = notebook([{ pageType: 'pdf', pdfPageNumber: 1 }]);
  const result = await h.exportNotebookAsPdf({
    data, filename: 'broken', backgroundType: 'pdf', pdfBackgroundUri: 'file:///source.pdf',
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /no readable size/);
  assert.equal(h.printCalls.length, 0);
});

test('vector pages print on the note paper, or the source sheet for PDF pages', async () => {
  const { exports, output, projections } = vectorHarness();
  const data = notebook([{}, { pageType: 'pdf', pdfPageNumber: 3 }]);
  const a4 = { kind: 'a4', widthPt: 595.28, heightPt: 841.89 };
  await exports.exportVectorNotebook(data, 'file:///a.pdf', { backgroundType: 'pdf', pageSize: a4 }, 2, [0, 1]);
  assert.deepEqual(output.map(page => page.sheet), [{ width: 595.28, height: 841.89 }, 'source']);
  assert.deepEqual(output.map(page => [page.width, page.height]), [[1640, 2320], [1640, 2320]]);
  assert.equal(projections.length, 1);
});

test('a PDF export rejects non-finite source page sizes instead of printing them', async () => {
  const h = harness({}, { pdfPageSizes: [{ width: Infinity, height: 792 }] });
  const data = notebook([{ pageType: 'pdf', pdfPageNumber: 1 }]);
  const result = await h.exportNotebookAsPdf({
    data, filename: 'huge', backgroundType: 'pdf', pdfBackgroundUri: 'file:///source.pdf',
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /no readable size/);
  assert.equal(h.printCalls.length, 0);
});

test('Android writes an A4 note natively on exact A4 sheets, with no WebView print and no merge', async () => {
  const writer = rasterWriter();
  const h = harness({}, { platform: 'android', rasterPdf: writer });
  const a4 = { kind: 'a4', widthPt: 595.28, heightPt: 841.89 };

  const result = await h.exportNotebookAsPdf({ data: notebook([{}, {}, {}]), filename: 'a4', pageSize: a4 });

  assert.equal(result.ok, true);
  assert.equal(result.uri, 'file:///cache/pdf-raster/pdf-1.pdf');
  assert.equal(h.printCalls.length, 0);
  assert.equal(h.mergeCalls.length, 0);
  const [session] = writer.sessions;
  assert.equal(session.finished, true);
  assert.deepEqual(session.pages.map(page => [page.sheet.width, page.sheet.height]), Array(3).fill([595.28, 841.89]));
  assert.deepEqual(session.pages[0].layout, { width: 820, height: 1160 });
  assert.deepEqual(session.pages.map(page => page.layers.map(layer => layer.kind)), Array(3).fill(['raster']));
  const letter = rasterWriter();
  await harness({}, { platform: 'android', rasterPdf: letter }).renderNotebookPdf({ data: notebook([{}]), backgroundType: 'plain' });
  assert.deepEqual([letter.sessions[0].pages[0].sheet], [{ width: 612, height: 792 }], 'a note without a size stays Letter');
});

test('Android writes a long notebook into one file in page order while rendering in bounded batches', async () => {
  const writer = rasterWriter();
  const h = harness({}, { platform: 'android', rasterPdf: writer });

  const result = await h.exportNotebookAsPdf({ data: notebook(Array.from({ length: 20 }, () => ({}))), filename: 'long' });

  assert.equal(result.ok, true);
  assert.equal(writer.sessions.length, 1);
  assert.equal(writer.sessions[0].pages.length, 20);
  assert.ok(h.batchCalls.every(call => call[0].length <= 8));
  assert.deepEqual(writer.sessions[0].pages.map(page => page.layers[0].uri),
    [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4].map(n => 'data:image/png;base64,' + n));
  assert.equal(h.mergeCalls.length, 0);
});

test('Android pages carry their photo, text and ink as positioned layers', async () => {
  const writer = rasterWriter();
  const h = harness({ 'file:///photo.png': 'cGhvdG8=' }, { platform: 'android', rasterPdf: writer });
  const data = notebook([{
    insertedElements: [{ id: 'p', type: 'image', sourceUri: 'file:///photo.png', x: 40, y: 50, width: 200, height: 100,
      rotation: 90, cropRect: { x: 0.25, y: 0, width: 0.5, height: 1 } }],
    textBoxes: [{ id: 't', x: 10, y: 20, width: 300, height: 80, content: 'Lab <notes>', color: '#1a2b3c', fontSize: 22 }],
  }]);

  assert.equal((await h.exportNotebookAsPdf({ data, filename: 'layers' })).ok, true);

  const [page] = writer.sessions[0].pages;
  // Same order as the HTML printer: visualLayerOrder puts an unordered text box under the photo.
  assert.deepEqual(page.layers.map(layer => layer.kind), ['raster', 'text', 'image', 'raster']);
  assert.equal(page.layers[3].ink, true, 'ink is drawn above the overlays it was split from');
  assert.deepEqual(page.layers[2], {
    kind: 'image', uri: 'data:image/png;base64,cGhvdG8=', x: 40, y: 50, width: 200, height: 100, rotation: 90,
    image: { left: -100, top: -0, width: 400, height: 100 },
  });
  assert.deepEqual(page.layers[1], { kind: 'text', content: 'Lab <notes>', x: 10, y: 20, width: 300, height: 80, fontSize: 22, color: '#1a2b3c' });
});

test('an Android page that cannot be drawn fails the export and discards the partial PDF', async () => {
  const writer = rasterWriter({ failOnPage: 1 });
  const h = harness({}, { platform: 'android', rasterPdf: writer });

  const result = await h.exportNotebookAsPdf({ data: notebook([{}, {}, {}]), filename: 'oom' });

  assert.equal(result.ok, false);
  assert.match(result.error, /Not enough memory/);
  assert.equal(writer.sessions[0].cancelled, true);
  assert.equal(writer.sessions[0].finished, false);
  assert.deepEqual(h.deletedFiles, []);
});

test('Android never falls back to the WebView printer when the native writer is missing', async () => {
  const h = harness({}, { platform: 'android' });

  const result = await h.exportNotebookAsPdf({ data: notebook([{}]), filename: 'missing-writer' });

  assert.equal(result.ok, false);
  assert.match(result.error, /PDF export is unavailable on this device/);
  assert.equal(h.printCalls.length, 0);
});
