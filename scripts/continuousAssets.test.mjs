import assert from 'node:assert/strict';
import test from 'node:test';
import { assetInNotebook, patchForOwner, assetsForPage, indexAssetsByPage, duplicateAssetPosition } from '../src/utils/continuousAssets.ts';
import { documentVisualLayers, overlayLayerBoundaries } from '../src/utils/visualLayerOrder.ts';
import { assetArea } from '../src/utils/assetConfinement.ts';

test('moving an asset across its owner boundary preserves its identity and local storage', () => {
  const original = { id: 'image', y: 950, height: 200 };
  const view = assetInNotebook(original, 2, 1000);
  assert.equal(view.y, 2950);
  const patch = patchForOwner({ y: 1850, width: 120 }, 2, 1000);
  assert.deepEqual(patch, { y: -150, width: 120 });
  assert.equal(assetInNotebook({ ...original, ...patch }, 2, 1000).y, 1850);
  assert.equal(original.y, 950);
  assert.deepEqual(patchForOwner({ width: 40 }, 2, 1000), { width: 40 });
});

test('a crossing image projects into both pages without changing the saved object', () => {
  const image = { id: 'a', x: 50, y: 900, width: 100, height: 200, type: 'image' };
  const pages = [{ insertedElements: [image] }, {}, {}];
  assert.equal(assetsForPage(pages, 0, 1000).insertedElements[0].y, 900);
  assert.equal(assetsForPage(pages, 1, 1000).insertedElements[0].y, -100);
  assert.equal(assetsForPage(pages, 2, 1000).insertedElements.length, 0);
  assert.equal(image.y, 900);
  assert.equal(pages[1].insertedElements, undefined);
});

test('rotation can cross a boundary even when the unrotated rectangle does not', () => {
  const pages = [{ insertedElements: [{ id: 'r', y: 880, width: 400, height: 80, rotation: 90 }] }, {}];
  assert.equal(assetsForPage(pages, 1, 1000).insertedElements.length, 1);
});

test('text moved above its owner exports on the earlier page and across its seam', () => {
  const box = { id: 't', y: -100, height: 200, width: 100, content: 'hello' };
  const pages = [{}, { textBoxes: [box] }];
  assert.equal(assetsForPage(pages, 0, 1000).textBoxes[0].y, 900);
  assert.equal(assetsForPage(pages, 1, 1000).textBoxes[0].y, -100);
});


test('large export indexing visits each asset once and preserves exact seam boundaries', () => {
  let widthReads = 0;
  const pages = Array.from({ length: 1000 }, (_, i) => ({ insertedElements: [{
    id: String(i), y: 900, height: 100,
    get width() { widthReads++; return 100; },
  }] }));
  const indexed = indexAssetsByPage(pages, 1000);
  assert.equal(indexed.length, 1000);
  assert.ok(widthReads <= 4000, 'indexing must not revisit all assets for each page');
  assert.ok(indexed.every((page) => page.insertedElements.length === 1));
  assert.equal(indexed[999].insertedElements[0].id, '999');
});

test('invalid geometry fails explicitly instead of producing an incomplete PDF', () => {
  assert.throws(() => indexAssetsByPage([{ insertedElements: [{ y: NaN }] }], 1000), /invalid geometry/);
});


test('duplication keeps cross-page and negative-owner positions, bounded by the notebook', () => {
  const documentArea = assetArea('document', 0, 600, 1000, 3);
  assert.deepEqual(duplicateAssetPosition({ x: 20, y: 950, width: 100, height: 200 }, 0, 1000, documentArea), { x: 40, y: 970 });
  assert.deepEqual(duplicateAssetPosition({ x: 20, y: -150, width: 100, height: 200 }, 2, 1000, documentArea), { x: 40, y: -130 });
  assert.deepEqual(duplicateAssetPosition({ x: 550, y: 900, width: 100, height: 200 }, 2, 1000, documentArea), { x: 500, y: 800 });
});

test('in horizontal paging a duplicate stays on the shown page', () => {
  const page0 = assetArea('page', 0, 600, 1000, 3);
  assert.deepEqual(duplicateAssetPosition({ x: 20, y: 950, width: 100, height: 200 }, 0, 1000, page0), { x: 40, y: 800 });
  // A rotated image is kept in by its rotated bounds.
  assert.deepEqual(duplicateAssetPosition({ x: 20, y: 850, width: 200, height: 100, rotation: 90 }, 0, 1000, page0),
    { x: 40, y: 850 });
  // An image without a stored size is drawn at 240 x 240.
  assert.deepEqual(duplicateAssetPosition({ x: 0, y: 900 }, 0, 1000, page0), { x: 20, y: 760 });
  // An image owned by page 0 but duplicated while page 1 shows lands on page 1.
  assert.deepEqual(duplicateAssetPosition({ x: 20, y: 300, width: 100, height: 200 }, 0, 1000, assetArea('page', 1, 600, 1000, 3)),
    { x: 40, y: 1000 });
  // An image taller than the page shrinks to fit it.
  assert.deepEqual(duplicateAssetPosition({ x: 0, y: 0, width: 600, height: 1200 }, 0, 1000, page0),
    { x: 70, y: 0, width: 500, height: 1000 });
});

test('placement rejects invalid geometry instead of storing it', () => {
  assert.throws(() => duplicateAssetPosition({ x: NaN, y: 0, width: 100, height: 100 }, 0, 1000, assetArea('page', 0, 600, 1000, 3)),
    /invalid geometry/);
  assert.throws(() => assetArea('page', 0, 0, 1000, 3), /Invalid page geometry/);
});

test('editing selected text does not rebuild native image layers on every keystroke', () => {
  const box = { id: 't', x: 10, y: 20, width: 200, content: 'first', color: '#000000', layerOrder: 6 };
  const page = { id: 'page', textBoxes: [box] };
  const selection = {type: 'text', id: 't', pageIndex: 0};
  const layers = () => JSON.stringify(documentVisualLayers([page], 1000, selection, true, () => 0xff000000));
  const before = layers();
  box.content = 'first and more';
  assert.equal(layers(), before);
  assert.notEqual(JSON.stringify(documentVisualLayers([page], 1000, null, false, () => 0xff000000)), before);
});

test('legacy overlays preserve ink, back-image, text and front-image ordering', () => {
  const back = {id: 'back', type: 'image', zIndex: -1};
  const front = {id: 'front', type: 'image'};
  const text = {id: 'text', color: '#000000'};
  assert.deepEqual(overlayLayerBoundaries([front, back], [text]), [2, 3, 4]);
});

test('long notebooks retain all layer orders while decoding only nearby assets', () => {
  const pages = Array.from({ length: 100 }, (_, i) => ({id: String(i), insertedElements: [{
    id: 'photo', sourceUri: 'file:///photo.png', x: 0, y: 100, width: 200, height: 200, layerOrder: i + 5,
  }]}));
  // This image belongs to page 90 but crosses into the prefetch range.
  pages[90].insertedElements[0].y = -33000;
  const layers = documentVisualLayers(pages, 1000, null, false, () => 0, 50, 2);
  assert.equal(layers.length, 100);
  assert.equal(layers[90].defer, false);
  assert.equal(layers[99].defer, true);
  assert.equal(layers[99].layerOrder, 104);
  assert.ok(layers.filter(layer => !layer.defer).length <= 19);
  assert.ok(layers[50].maxPixelSize < 4096);
});

test('rotated assets crossing the prefetch boundary remain visible', () => {
  const pages = [{id: '0', insertedElements: [{id: 'r', sourceUri: 'file:///r.png', x: 0,
    y: 900, width: 400, height: 80, rotation: 90}]}];
  const layers = documentVisualLayers(pages, 1000, null, false, () => 0, 9, 2);
  assert.equal(layers[0].defer, false);
});
