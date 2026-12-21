import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EDGE_MARGIN,
  availableLength,
  clampedDragPosition,
  dockedPosition,
  estimatedBarSize,
  nearestEdge,
  isCompactFor,
  optionalSlots,
  resolveDockedEdge,
  showsPresetStrip,
  toolbarContent,
  toolbarLength,
} from '../src/components/editor/toolbarDocking.ts';

const content = { buttons: 13, dividers: 2 };
const insets = { top: 74, bottom: 20, left: 0, right: 0 };
const ipadPortrait = { width: 820, height: 1180 };
const ipadLandscape = { width: 1180, height: 820 };

function dock(preferred, container, dockInsets = insets) {
  const edge = resolveDockedEdge(preferred, container, dockInsets, content);
  const bar = estimatedBarSize(edge, container, content);
  return { edge, bar, position: dockedPosition(edge, bar, container, dockInsets) };
}

test('a right-docked toolbar stays flush with the right edge after rotating to landscape', () => {
  const portrait = dock('right', ipadPortrait);
  const landscape = dock('right', ipadLandscape);

  assert.equal(portrait.edge, 'right');
  assert.equal(portrait.position.x + portrait.bar.width, ipadPortrait.width - EDGE_MARGIN);
  assert.equal(landscape.edge, 'right');
  assert.equal(landscape.position.x + landscape.bar.width, ipadLandscape.width - EDGE_MARGIN);
  const usableMiddle = (insets.top + ipadLandscape.height - insets.bottom) / 2;
  assert.equal(landscape.position.y + landscape.bar.height / 2, usableMiddle);
});

test('every edge re-docks to the same edge after portrait/landscape round trips', () => {
  for (const edge of ['top', 'bottom', 'left', 'right']) {
    for (const container of [ipadPortrait, ipadLandscape, ipadPortrait]) {
      const placed = dock(edge, container);
      assert.equal(placed.edge, edge, `${edge} in ${container.width}x${container.height}`);
      const right = placed.position.x + placed.bar.width;
      const bottom = placed.position.y + placed.bar.height;
      if (edge === 'left') assert.equal(placed.position.x, EDGE_MARGIN);
      if (edge === 'right') assert.equal(right, container.width - EDGE_MARGIN);
      if (edge === 'top') assert.equal(placed.position.y, insets.top + EDGE_MARGIN);
      if (edge === 'bottom') assert.equal(bottom, container.height - insets.bottom - EDGE_MARGIN);
    }
  }
});

test('a horizontal toolbar that cannot fit a narrow split pane turns vertical and returns when room comes back', () => {
  const splitPane = { width: 409, height: 1180 };

  assert.equal(resolveDockedEdge('top', splitPane, insets, content), 'left');
  assert.equal(resolveDockedEdge('bottom', splitPane, insets, content), 'left');
  assert.equal(resolveDockedEdge('top', ipadPortrait, insets, content), 'top');
});

test('a vertical toolbar that cannot fit a short Stage Manager window turns horizontal', () => {
  const shortWindow = { width: 900, height: 480 };

  assert.equal(resolveDockedEdge('right', shortWindow, insets, content), 'top');
  assert.equal(resolveDockedEdge('right', ipadLandscape, insets, content), 'right');
});

test('when neither orientation fits, the one with more room is used', () => {
  const tiny = { width: 300, height: 360 };
  const edge = resolveDockedEdge('top', tiny, insets, content);
  const horizontalSlack = availableLength('top', tiny, insets) - toolbarLength(content, true);
  const verticalSlack = availableLength('left', tiny, insets) - toolbarLength(content, false);

  assert.equal(edge, horizontalSlack >= verticalSlack ? 'top' : 'left');
});

test('docked positions never leave the container, even when the bar is larger than it', () => {
  const container = { width: 320, height: 240 };
  const bar = { width: 600, height: 400 };
  const position = dockedPosition('right', bar, container, insets);

  assert.equal(position.x, EDGE_MARGIN);
  assert.equal(position.y, insets.top + EDGE_MARGIN);
});

test('side safe-area insets are respected on both vertical edges', () => {
  const notched = { ...insets, left: 47, right: 47 };
  const container = { width: 932, height: 430 };
  const bar = { width: 50, height: 300 };

  assert.equal(dockedPosition('left', bar, container, notched).x, 47 + EDGE_MARGIN);
  assert.equal(dockedPosition('right', bar, container, notched).x, 932 - 47 - EDGE_MARGIN - 50);
});

test('the release point picks the closest edge', () => {
  const bar = { width: 50, height: 300 };

  assert.equal(nearestEdge({ x: 1100, y: 300 }, bar, ipadLandscape, insets), 'right');
  assert.equal(nearestEdge({ x: 10, y: 300 }, bar, ipadLandscape, insets), 'left');
  assert.equal(nearestEdge({ x: 500, y: 80 }, { width: 500, height: 50 }, ipadLandscape, insets), 'top');
  assert.equal(nearestEdge({ x: 500, y: 760 }, { width: 500, height: 50 }, ipadLandscape, insets), 'bottom');
});

test('dragging is clamped inside the usable area', () => {
  const bar = { width: 500, height: 50 };

  assert.deepEqual(clampedDragPosition({ x: -40, y: -40 }, bar, ipadLandscape, insets),
    { x: EDGE_MARGIN, y: insets.top + EDGE_MARGIN });
  assert.deepEqual(clampedDragPosition({ x: 5000, y: 5000 }, bar, ipadLandscape, insets),
    { x: 1180 - 500 - EDGE_MARGIN, y: 820 - insets.bottom - 50 - EDGE_MARGIN });
});

test('preset slots fill only the room left after the fixed buttons', () => {
  const fixed = toolbarLength(content, false);
  const wide = { width: fixed + EDGE_MARGIN * 2 + 38 * 3 + 5, height: 1000 };

  assert.equal(optionalSlots('top', wide, { top: 0, bottom: 0, left: 0, right: 0 }, content), 3);
  assert.equal(optionalSlots('top', { width: 200, height: 1000 }, insets, content), 0);
});

// Eight tools (pen, highlighter, crayon, calligraphy, eraser, lasso, text, image).
const TOOL_COUNT = 8;
const phoneInsets = { top: 103, bottom: 34, left: 0, right: 0 };

test('content counts only rendered buttons: no presets button or second divider without the preset strip', () => {
  assert.deepEqual(toolbarContent(TOOL_COUNT, false), { buttons: 11, dividers: 1 });
  assert.deepEqual(toolbarContent(TOOL_COUNT, true), { buttons: 12, dividers: 2 });
});

test('the preset strip shows only on iPad-sized panes and only once a preset exists', () => {
  assert.equal(showsPresetStrip(0, ipadPortrait), false);
  assert.equal(showsPresetStrip(2, ipadPortrait), true);
  assert.equal(showsPresetStrip(2, { width: 507, height: 1024 }), true);
  for (const phone of [{ width: 375, height: 667 }, { width: 393, height: 852 }, { width: 852, height: 393 }, { width: 440, height: 956 }]) {
    assert.equal(showsPresetStrip(4, phone), false, `${phone.width}x${phone.height}`);
  }
  assert.equal(showsPresetStrip(4, { width: 375, height: 1024 }), false, 'narrow iPad split pane');
});

test('iPhone portrait docks the toolbar across the top at 375, 393, 402, 430 and 440pt', () => {
  for (const width of [375, 393, 402, 430, 440]) {
    const container = { width, height: 852 };
    const presets = showsPresetStrip(3, container);
    const phoneContent = toolbarContent(TOOL_COUNT, presets);
    assert.equal(presets, false);
    assert.equal(isCompactFor('top', container), true, `${width}pt uses compact buttons`);
    assert.equal(resolveDockedEdge('top', container, phoneInsets, phoneContent), 'top', `${width}pt docks on top`);
    assert.ok(toolbarLength(phoneContent, true) <= availableLength('top', container, phoneInsets), `${width}pt fits`);
  }
});

test('a 393pt iPhone with no presets docks on top with the bar inside the edge margins', () => {
  const container = { width: 393, height: 852 };
  const phoneContent = toolbarContent(TOOL_COUNT, false);
  const edge = resolveDockedEdge('top', container, phoneInsets, phoneContent);
  const bar = estimatedBarSize(edge, container, phoneContent);
  const position = dockedPosition(edge, bar, container, phoneInsets);

  assert.equal(edge, 'top');
  assert.ok(position.x >= EDGE_MARGIN);
  assert.ok(position.x + bar.width <= container.width - EDGE_MARGIN);
  assert.equal(position.y, phoneInsets.top + EDGE_MARGIN);
});

test('a 375pt iPhone docks on top and also when the user prefers the bottom edge', () => {
  const container = { width: 375, height: 667 };
  const phoneContent = toolbarContent(TOOL_COUNT, false);
  assert.equal(resolveDockedEdge('top', container, phoneInsets, phoneContent), 'top');
  assert.equal(resolveDockedEdge('bottom', container, phoneInsets, phoneContent), 'bottom');
  assert.equal(optionalSlots('top', container, phoneInsets, phoneContent), 0);
});

test('the 1.4 content with the presets button and record button would not have fit a 393pt iPhone', () => {
  const regressed = { buttons: TOOL_COUNT + 5, dividers: 2 };
  assert.equal(resolveDockedEdge('top', { width: 393, height: 852 }, phoneInsets, regressed), 'left');
});

test('with find open the phone toolbar stays on top, below the find bar', () => {
  // The editor adds the find bar's height to the toolbar's top inset while find is open.
  const findBarHeight = 52;
  const findInsets = { ...phoneInsets, top: phoneInsets.top + findBarHeight };
  for (const container of [{ width: 375, height: 667 }, { width: 393, height: 852 }]) {
    const phoneContent = toolbarContent(TOOL_COUNT, false);
    const edge = resolveDockedEdge('top', container, findInsets, phoneContent);
    const bar = estimatedBarSize(edge, container, phoneContent);
    const position = dockedPosition(edge, bar, container, findInsets);
    assert.equal(edge, 'top', `${container.width}pt docks on top with find open`);
    assert.equal(position.y, findInsets.top + EDGE_MARGIN, 'The bar sits below the find bar');
  }
});
