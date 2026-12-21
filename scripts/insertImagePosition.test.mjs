import assert from 'node:assert/strict';
import test from 'node:test';
import { insertImagePosition } from '../src/utils/insertImagePosition.ts';

test('inserts at the visible position after scrolling and zooming', () => {
  const transform = { scale: 2, translateX: -100, translateY: -2000, containerWidth: 1024, containerHeight: 1000 };
  assert.deepEqual(insertImagePosition(transform, 820, 1000, 4, 16, 200, 200, 0, 'document'),
    { pageIndex: 1, x: 360, y: 384, width: 200, height: 200 });
});

test('clamps image placement to the notebook and handles a missing transform', () => {
  assert.deepEqual(insertImagePosition(null, 820, 1000, 3, 16, 200, 200, 2, 'document'),
    { pageIndex: 2, x: 310, y: 400, width: 200, height: 200 });
  const transform = { scale: 1, translateX: 10000, translateY: 10000, containerWidth: 800, containerHeight: 1000 };
  assert.deepEqual(insertImagePosition(transform, 820, 1000, 3, 16, 200, 200, 0, 'document'),
    { pageIndex: 0, x: 0, y: 0, width: 200, height: 200 });
});

test('in horizontal paging an image goes on the shown page, not a masked neighbor', () => {
  // At fit the viewport center can sit below the shown page, in page 3.
  const transform = { scale: 1, translateX: 0, translateY: -1466, containerWidth: 820, containerHeight: 1200 };
  assert.deepEqual(insertImagePosition(transform, 820, 1000, 3, 16, 200, 200, 1, 'document'),
    { pageIndex: 2, x: 310, y: -50, width: 200, height: 200 });
  assert.deepEqual(insertImagePosition(transform, 820, 1000, 3, 16, 200, 200, 1, 'page'),
    { pageIndex: 1, x: 310, y: 800, width: 200, height: 200 });
  // An image larger than the page shrinks to fit it.
  assert.deepEqual(insertImagePosition(null, 820, 300, 3, 16, 360, 360, 0, 'page'),
    { pageIndex: 0, x: 260, y: 0, width: 300, height: 300 });
});
