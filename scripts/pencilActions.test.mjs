import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PENCIL_SETTINGS,
  actionForSystemPreference,
  actionsForGesture,
  commandForAction,
  PENCIL_ACTIONS,
  PENCIL_GESTURES,
  eraserReturnTool,
  parsePencilSettings,
  pencilSettingsNeedRewrite,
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

test('undo and none map directly', () => {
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

test('Apple Pencil follows the system setting and the stylus button toggles the eraser by default', () => {
  assert.deepEqual(DEFAULT_PENCIL_SETTINGS, { tap: 'system', squeeze: 'system', stylusButton: 'toggleEraser' });
});

test('there is no long squeeze gesture and no recording action any more', () => {
  assert.equal(PENCIL_GESTURES.includes('longSqueeze'), false);
  assert.equal(PENCIL_ACTIONS.includes('toggleRecording'), false);
});

test('a stored long squeeze or recording choice from an earlier 1.4 build is dropped cleanly', () => {
  const stored = '{"tap":"toggleEraser","squeeze":"toggleRecording","longSqueeze":"undo","stylusButton":"toggleLasso"}';

  assert.deepEqual(parsePencilSettings(stored), { tap: 'toggleEraser', squeeze: 'system', stylusButton: 'toggleLasso' });
  assert.equal(pencilSettingsNeedRewrite(stored), true);
});

test('only stored values that differ from their parsed form are rewritten', () => {
  assert.equal(pencilSettingsNeedRewrite(null), false);
  assert.equal(pencilSettingsNeedRewrite('{"tap":"undo","squeeze":"system","stylusButton":"toggleEraser"}'), false);
  assert.equal(pencilSettingsNeedRewrite(JSON.stringify(DEFAULT_PENCIL_SETTINGS)), false);
  // A partial value is written out in full once; the user's choice is kept.
  assert.equal(pencilSettingsNeedRewrite('{"tap":"undo"}'), true);
  assert.equal(parsePencilSettings('{"tap":"undo"}').tap, 'undo');
  assert.equal(pencilSettingsNeedRewrite('{"tap":"undo","squeeze":"system","stylusButton":"toggleEraser","longSqueeze":"toggleRecording"}'), true);
  assert.equal(pencilSettingsNeedRewrite('{"stylusButton":"system"}'), true);
  assert.equal(pencilSettingsNeedRewrite('garbage'), true);
  assert.equal(pencilSettingsNeedRewrite('[1]'), true);
});

test('the stylus button cannot follow the system Pencil setting', () => {
  assert.equal(actionsForGesture('stylusButton').includes('system'), false);
  assert.equal(actionsForGesture('squeeze').includes('system'), true);
  assert.deepEqual(parsePencilSettings('{"stylusButton":"system"}'), DEFAULT_PENCIL_SETTINGS);
});

test('after an eraser stroke the editor returns to the last drawing tool', () => {
  assert.equal(eraserReturnTool('highlighter'), 'highlighter');
  assert.equal(eraserReturnTool('calligraphy'), 'calligraphy');
  assert.equal(eraserReturnTool('eraser'), 'pen');
});
