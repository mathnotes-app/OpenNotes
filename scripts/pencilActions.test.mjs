import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PENCIL_SETTINGS,
  actionForSystemPreference,
  actionsForGesture,
  commandForAction,
  eraserReturnTool,
  gestureForEvent,
  parsePencilSettings,
  resolvePencilAction,
} from '../src/pencil/pencilActions.ts';

const presets = [
  { id: 'black', name: 'Black', toolType: 'pen', color: '#111113', width: 3 },
  { id: 'yellow', name: 'Yellow', toolType: 'highlighter', color: '#FFE066', width: 14 },
];

function context(overrides = {}) {
  return {
    current: { toolType: 'pen', color: '#111113', width: 3 },
    previousTool: 'highlighter',
    lastDrawingTool: 'pen',
    presets,
    supportsColor: (tool) => ['pen', 'highlighter', 'crayon', 'calligraphy', 'text'].includes(tool),
    ...overrides,
  };
}

test('the system preference maps to the matching editor action', () => {
  assert.equal(actionForSystemPreference('switchEraser'), 'toggleEraser');
  assert.equal(actionForSystemPreference('switchPrevious'), 'previousTool');
  assert.equal(actionForSystemPreference('showColorPalette'), 'colorPicker');
  assert.equal(actionForSystemPreference('showInkAttributes'), 'colorPicker');
  assert.equal(actionForSystemPreference('showContextualPalette'), 'colorPicker');
  assert.equal(actionForSystemPreference('ignore'), 'none');
  assert.equal(actionForSystemPreference('runSystemShortcut'), 'none');
  assert.equal(actionForSystemPreference('unknown'), 'none');
});

test('an explicit choice overrides the system preference', () => {
  assert.equal(resolvePencilAction('system', 'switchEraser'), 'toggleEraser');
  assert.equal(resolvePencilAction('undo', 'switchEraser'), 'undo');
  assert.equal(resolvePencilAction('none', 'showColorPalette'), 'none');
});

test('toggle eraser switches to the eraser and back to the previous tool', () => {
  assert.deepEqual(commandForAction('toggleEraser', context()), { kind: 'selectTool', tool: 'eraser' });
  assert.deepEqual(
    commandForAction('toggleEraser', context({ current: { toolType: 'eraser', color: '#000', width: 18 }, previousTool: 'crayon' })),
    { kind: 'selectTool', tool: 'crayon' },
  );
});

test('leaving the eraser with no distinct previous tool returns to the last drawing tool', () => {
  const eraser = { toolType: 'eraser', color: '#000', width: 18 };

  assert.deepEqual(commandForAction('toggleEraser', context({ current: eraser, previousTool: null, lastDrawingTool: 'calligraphy' })),
    { kind: 'selectTool', tool: 'calligraphy' });
  assert.deepEqual(commandForAction('toggleEraser', context({ current: eraser, previousTool: 'eraser', lastDrawingTool: 'pen' })),
    { kind: 'selectTool', tool: 'pen' });
});

test('toggle lasso enters and leaves the lasso', () => {
  assert.deepEqual(commandForAction('toggleLasso', context()), { kind: 'selectTool', tool: 'select' });
  assert.deepEqual(
    commandForAction('toggleLasso', context({ current: { toolType: 'select', color: '#000', width: 0 }, previousTool: 'highlighter' })),
    { kind: 'selectTool', tool: 'highlighter' },
  );
});

test('previous tool switches back, and does nothing without a different previous tool', () => {
  assert.deepEqual(commandForAction('previousTool', context()), { kind: 'selectTool', tool: 'highlighter' });
  assert.deepEqual(commandForAction('previousTool', context({ previousTool: null })), { kind: 'none' });
  assert.deepEqual(commandForAction('previousTool', context({ previousTool: 'pen' })), { kind: 'none' });
});

test('cycling presets advances from the active preset and is a no-op without presets', () => {
  assert.deepEqual(commandForAction('cyclePresets', context()), { kind: 'applyPreset', preset: presets[1] });
  assert.deepEqual(commandForAction('cyclePresets', context({ presets: [] })), { kind: 'none' });
});

test('the color picker opens for the active tool, or the last drawing tool when it has no color', () => {
  assert.deepEqual(commandForAction('colorPicker', context()), { kind: 'openColorPicker', tool: 'pen' });
  assert.deepEqual(
    commandForAction('colorPicker', context({ current: { toolType: 'eraser', color: '#000', width: 18 }, lastDrawingTool: 'crayon' })),
    { kind: 'openColorPicker', tool: 'crayon' },
  );
});

test('recording, undo and none map directly', () => {
  assert.deepEqual(commandForAction('toggleRecording', context()), { kind: 'toggleRecording' });
  assert.deepEqual(commandForAction('undo', context()), { kind: 'undo' });
  assert.deepEqual(commandForAction('none', context()), { kind: 'none' });
});

test('stored settings are validated and default to the system preference', () => {
  assert.deepEqual(parsePencilSettings(null), DEFAULT_PENCIL_SETTINGS);
  assert.deepEqual(parsePencilSettings('{"tap":"undo","squeeze":"cyclePresets"}'), {
    ...DEFAULT_PENCIL_SETTINGS, tap: 'undo', squeeze: 'cyclePresets',
  });
  assert.deepEqual(parsePencilSettings('{"tap":"launchMissiles"}'), DEFAULT_PENCIL_SETTINGS);
  assert.deepEqual(parsePencilSettings('garbage'), DEFAULT_PENCIL_SETTINGS);
});

test('long squeeze and the stylus button start out doing nothing', () => {
  assert.equal(DEFAULT_PENCIL_SETTINGS.longSqueeze, 'none');
  assert.equal(DEFAULT_PENCIL_SETTINGS.stylusButton, 'none');
});

test('settings stored before the new gestures existed keep their values and gain the defaults', () => {
  assert.deepEqual(parsePencilSettings('{"tap":"toggleEraser","squeeze":"system"}'), {
    tap: 'toggleEraser', squeeze: 'system', longSqueeze: 'none', stylusButton: 'none',
  });
  assert.deepEqual(parsePencilSettings('{"longSqueeze":"undo","stylusButton":"toggleLasso"}'), {
    ...DEFAULT_PENCIL_SETTINGS, longSqueeze: 'undo', stylusButton: 'toggleLasso',
  });
});

test('the stylus button cannot follow the system Pencil setting', () => {
  assert.equal(actionsForGesture('stylusButton').includes('system'), false);
  assert.equal(actionsForGesture('longSqueeze').includes('system'), true);
  assert.deepEqual(parsePencilSettings('{"stylusButton":"system"}'), DEFAULT_PENCIL_SETTINGS);
});

test('without a long squeeze action every squeeze acts on release, however long it was held', () => {
  const settings = DEFAULT_PENCIL_SETTINGS;
  assert.equal(gestureForEvent({ kind: 'squeeze', heldPastLongSqueeze: false }, settings), 'squeeze');
  assert.equal(gestureForEvent({ kind: 'squeeze', heldPastLongSqueeze: true }, settings), 'squeeze');
  assert.equal(gestureForEvent({ kind: 'longSqueeze' }, settings), null);
});

test('with a long squeeze action, holding fires it once and the release is ignored', () => {
  const settings = { ...DEFAULT_PENCIL_SETTINGS, longSqueeze: 'toggleLasso' };
  assert.equal(gestureForEvent({ kind: 'longSqueeze' }, settings), 'longSqueeze');
  assert.equal(gestureForEvent({ kind: 'squeeze', heldPastLongSqueeze: true }, settings), null);
  assert.equal(gestureForEvent({ kind: 'squeeze', heldPastLongSqueeze: false }, settings), 'squeeze');
  assert.equal(gestureForEvent({ kind: 'squeeze' }, settings), 'squeeze');
});

test('taps and the stylus button map to their own settings', () => {
  assert.equal(gestureForEvent({ kind: 'tap' }, DEFAULT_PENCIL_SETTINGS), 'tap');
  assert.equal(gestureForEvent({ kind: 'stylusButton' }, DEFAULT_PENCIL_SETTINGS), 'stylusButton');
});

test('after an eraser stroke the editor returns to the last drawing tool', () => {
  assert.equal(eraserReturnTool('highlighter'), 'highlighter');
  assert.equal(eraserReturnTool('calligraphy'), 'calligraphy');
  assert.equal(eraserReturnTool('eraser'), 'pen');
});
