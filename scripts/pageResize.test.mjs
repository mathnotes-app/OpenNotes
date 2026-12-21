import test from 'node:test';
import assert from 'node:assert/strict';
import { drawingContentBottom, payloadContentBottom } from '../src/utils/strokePayloadBounds.ts';
import { pageContentBottom, pageNumberList, planPageResize } from '../src/utils/pageResize.ts';

/** Builds an engine binary drawing (little-endian) the way DrawingSerialization writes it. */
function drawing(strokes, version = 4, trailer = []) {
  const bytes = [];
  const view = new DataView(new ArrayBuffer(4));
  const u32 = value => { view.setUint32(0, value, true); bytes.push(...new Uint8Array(view.buffer)); };
  const f32 = value => { view.setFloat32(0, value, true); bytes.push(...new Uint8Array(view.buffer)); };
  u32(version);
  u32(strokes.length);
  for (const stroke of strokes) {
    bytes.push(stroke.eraser ? 1 : 0);
    u32(0xff202020);
    f32(stroke.width ?? 4);
    bytes.push(255);
    u32(stroke.points.length);
    for (const [x, y, calculatedWidth = 0] of stroke.points) { f32(x); f32(y); f32(1); f32(0); f32(1.57); f32(calculatedWidth); }
    u32(stroke.affected?.length ?? 0);
    for (const index of stroke.affected ?? []) u32(index);
    if (version >= 2) f32(1);
    if (version >= 3) { const tool = stroke.tool ?? 'pen'; u32(tool.length); bytes.push(...Buffer.from(tool)); }
    if (version >= 4) { u32(stroke.erasedBy?.length ?? 0); for (const c of stroke.erasedBy ?? []) { f32(c[0]); f32(c[1]); f32(c[2]); } }
  }
  bytes.push(...trailer);
  return new Uint8Array(bytes);
}

const payload = strokes => JSON.stringify({ pages: { 0: Buffer.from(drawing(strokes)).toString('base64') } });

test('the lowest ink edge includes half the stroke width and ignores erasers', () => {
  const bytes = drawing([
    { points: [[10, 100, 6], [12, 400, 8]] },
    { eraser: true, points: [[5, 2000, 30]] },
    { tool: 'highlighter-chisel', points: [[1, 300]], width: 20, erasedBy: [[1, 1, 3]], affected: [0] },
  ]);
  assert.equal(drawingContentBottom(bytes), 404);
});

test('older drawing versions and an Android layer trailer are read', () => {
  assert.equal(drawingContentBottom(drawing([{ points: [[0, 50, 10]] }], 1)), 55);
  assert.equal(drawingContentBottom(drawing([{ points: [[0, 50, 10]] }], 3, [1, 2, 3, 4, 5, 6, 7, 8])), 55);
});

test('empty and malformed payloads are distinguished', () => {
  assert.equal(payloadContentBottom('{"pages":{}}'), null);
  assert.equal(payloadContentBottom(undefined), null);
  assert.throws(() => drawingContentBottom(drawing([{ points: [[0, 50]] }]).slice(0, 20)), /truncated/);
  assert.throws(() => drawingContentBottom(drawing([], 9)), /Unsupported/);
});

test('page content bottom converts device pixels and includes text boxes and images', () => {
  const page = { data: payload([{ points: [[0, 1800, 4]] }]), textBoxes: [{ y: 800, height: 80 }], insertedElements: [] };
  assert.equal(pageContentBottom(page, 2), 901);
  assert.equal(pageContentBottom({ ...page, textBoxes: [{ y: 900, height: 80 }] }, 2), 980);
  assert.equal(pageContentBottom({ data: '{"pages":{}}', insertedElements: [{ y: 1000, height: 150 }] }, 2), 1150);
});

test('shrinking reports only pages with content below the new edge and adds a page for the last one', () => {
  const pages = [
    { data: payload([{ points: [[0, 2100, 4]] }]) }, // 1051 layout units: fits 1061
    { data: payload([{ points: [[0, 2300, 4]] }]) }, // 1151: below 1061
    { data: '{"pages":{}}', textBoxes: [{ y: 1040, height: 60 }] }, // 1100: below 1061
  ];
  assert.deepEqual(planPageResize(pages, 1061, 2), { overflowPages: [1, 2], appendPage: true });
  assert.deepEqual(planPageResize(pages, 1160, 2), { overflowPages: [], appendPage: false });
  assert.deepEqual(planPageResize(pages.slice(0, 2), 1100, 2), { overflowPages: [1], appendPage: true });
  assert.deepEqual(planPageResize(pages.slice(0, 1), 1061, 2), { overflowPages: [], appendPage: false });
});

test('ink exactly at the old edge is not reported', () => {
  assert.deepEqual(planPageResize([{ data: payload([{ points: [[0, 2121.6, 0]], width: 0 }]) }], 1061, 2),
    { overflowPages: [], appendPage: false });
});

test('page numbers in the warning are one-based', () => {
  assert.equal(pageNumberList([0, 2, 4]), '1, 3, 5');
  assert.throws(() => planPageResize([], 1061, 0), /density/);
});
