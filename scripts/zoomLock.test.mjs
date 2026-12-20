import test from 'node:test';
import assert from 'node:assert/strict';
import { fitScaleForWidth, lockRatio, lockedScale, parseZoomLocks, withZoomLock, zoomPercent } from '../src/utils/zoomLock.ts';

test('a lock is stored relative to fit-to-width and survives a different pane width', () => {
  const ratio = lockRatio(1.62, 1.35);
  assert.ok(Math.abs(ratio - 1.2) < 1e-9);
  assert.ok(Math.abs(lockedScale(ratio, 1) - 1.2) < 1e-9);
  assert.ok(Math.abs(lockedScale(ratio, 2) - 2.4) < 1e-9);
  assert.equal(zoomPercent(ratio), '120%');
});

test('locked scales stay within the editor zoom range', () => {
  assert.equal(lockedScale(10, 1), 5);
  assert.equal(lockedScale(0.01, 1), 0.25);
  assert.equal(lockedScale(1.5, Number.NaN), 1.5);
  assert.throws(() => lockRatio(0, 1));
  assert.throws(() => lockRatio(1, Number.POSITIVE_INFINITY));
});

test('stored locks are validated', () => {
  assert.deepEqual(parseZoomLocks(null), {});
  assert.deepEqual(parseZoomLocks('nope'), {});
  assert.deepEqual(parseZoomLocks('[1]'), {});
  assert.deepEqual(parseZoomLocks(JSON.stringify({ a: 1.2, b: -1, c: 'x', d: 1000 })), { a: 1.2 });
});

test('locking and unlocking one note leaves the others', () => {
  const locks = withZoomLock(withZoomLock({}, 'a', 1.1), 'b', 2);
  assert.deepEqual(locks, { a: 1.1, b: 2 });
  assert.deepEqual(withZoomLock(locks, 'a', null), { b: 2 });
  assert.deepEqual(withZoomLock(locks, 'a', 1.5), { b: 2, a: 1.5 });
});

test('the fit scale follows the pane width, never a pinned viewport', () => {
  assert.equal(fitScaleForWidth(1640), 2);
  assert.equal(fitScaleForWidth(820), 1);
  assert.equal(fitScaleForWidth(390), 1);
  // A lock at 1.5x fit survives a rotation from a wide to a narrow pane and back.
  const ratio = lockRatio(1.5 * fitScaleForWidth(1366), fitScaleForWidth(1366));
  assert.ok(Math.abs(lockedScale(ratio, fitScaleForWidth(1024)) - 1.5 * 1024 / 820) < 1e-9);
  assert.ok(Math.abs(lockedScale(ratio, fitScaleForWidth(1366)) - 1.5 * 1366 / 820) < 1e-9);
});
