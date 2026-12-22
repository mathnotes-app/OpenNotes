import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PEN_PRESET_LIMIT,
  PEN_PRESET_NAME_MAX,
  activePresetId,
  addPreset,
  defaultPresetName,
  deletePreset,
  effectiveTip,
  movePreset,
  nextPreset,
  parsePresets,
  renamePreset,
  serializePresets,
} from '../src/toolbar/penPresets.ts';
import { PEN_PRESETS_KEY, createPenPresetStore } from '../src/toolbar/penPresetStore.ts';

const pen = { toolType: 'pen', color: '#111113', width: 3 };
const red = { toolType: 'pen', color: '#FF3B30', width: 5 };
const marker = { toolType: 'highlighter', color: '#FFE066', width: 14 };

function listOf(...states) {
  return states.map((state, index) => ({ id: `p${index}`, name: `Preset ${index}`, ...state }));
}

function memoryStorage(initial = null) {
  const data = new Map(initial === null ? [] : [[PEN_PRESETS_KEY, initial]]);
  return {
    data,
    failWrites: false,
    async getItem(key) { return data.get(key) ?? null; },
    async setItem(key, value) {
      if (this.failWrites) throw new Error('disk full');
      data.set(key, value);
    },
  };
}

test('adding captures tool, color and size exactly', () => {
  const result = addPreset([], red, 'a', 'Red pen');

  assert.equal(result.ok, true);
  assert.deepEqual(result.presets, [{ id: 'a', name: 'Red pen', toolType: 'pen', color: '#FF3B30', width: 5 }]);
});

test('a full list rejects new presets with a "full" reason', () => {
  const full = listOf(...Array.from({ length: PEN_PRESET_LIMIT }, (_, i) => ({ ...pen, width: i + 1 })));

  assert.deepEqual(addPreset(full, red, 'x', 'Extra'), { ok: false, reason: 'full' });
});

test('saving the same tool, color and size twice is rejected as a duplicate', () => {
  const list = listOf(red);

  assert.deepEqual(addPreset(list, { ...red, color: '#ff3b30' }, 'dup', 'Again'), { ok: false, reason: 'duplicate' });
  assert.equal(addPreset(list, { ...red, width: 6 }, 'thicker', 'Thicker').ok, true);
});

test('only drawing tools can become presets', () => {
  assert.deepEqual(addPreset([], { toolType: 'eraser', color: '#000000', width: 18 }, 'e', 'Eraser'),
    { ok: false, reason: 'unsupportedTool' });
  assert.deepEqual(addPreset([], { toolType: 'select', color: '#000000', width: 0 }, 's', 'Lasso'),
    { ok: false, reason: 'unsupportedTool' });
});

test('names are trimmed, collapsed and length limited; blank names are rejected', () => {
  const list = listOf(pen);

  assert.equal(renamePreset(list, 'p0', '  Fine   black  ').presets[0].name, 'Fine black');
  assert.equal(renamePreset(list, 'p0', 'x'.repeat(80)).presets[0].name.length, PEN_PRESET_NAME_MAX);
  assert.deepEqual(renamePreset(list, 'p0', '   '), { ok: false, reason: 'invalidName' });
  assert.deepEqual(renamePreset(list, 'missing', 'Name'), { ok: false, reason: 'notFound' });
});

test('delete removes only the chosen preset and keeps order', () => {
  const list = listOf(pen, red, marker);

  assert.deepEqual(deletePreset(list, 'p1').presets.map((p) => p.id), ['p0', 'p2']);
});

test('move swaps neighbours and is a no-op at either end', () => {
  const list = listOf(pen, red, marker);

  assert.deepEqual(movePreset(list, 'p2', -1).presets.map((p) => p.id), ['p0', 'p2', 'p1']);
  assert.deepEqual(movePreset(list, 'p0', 1).presets.map((p) => p.id), ['p1', 'p0', 'p2']);
  assert.deepEqual(movePreset(list, 'p0', -1).presets.map((p) => p.id), ['p0', 'p1', 'p2']);
  assert.deepEqual(movePreset(list, 'p2', 1).presets.map((p) => p.id), ['p0', 'p1', 'p2']);
});

test('the active preset matches tool, width and color case-insensitively', () => {
  const list = listOf(pen, red);

  assert.equal(activePresetId(list, { toolType: 'pen', color: '#ff3b30', width: 5 }), 'p1');
  assert.equal(activePresetId(list, { toolType: 'pen', color: '#FF3B30', width: 6 }), null);
  assert.equal(activePresetId(list, { toolType: 'crayon', color: '#FF3B30', width: 5 }), null);
});

test('cycling advances from the matching preset and wraps around', () => {
  const list = listOf(pen, red, marker);

  assert.equal(nextPreset(list, red).id, 'p2');
  assert.equal(nextPreset(list, marker).id, 'p0');
  assert.equal(nextPreset(list, { toolType: 'crayon', color: '#000000', width: 9 }).id, 'p0');
  assert.equal(nextPreset([], pen), null);
});

test('default names number per tool and skip names already in use', () => {
  const list = [{ id: 'a', name: 'Pen 2', ...pen }];

  assert.equal(defaultPresetName(list, 'pen', 'Pen'), 'Pen 3');
  assert.equal(defaultPresetName(list, 'highlighter', 'Highlighter'), 'Highlighter 1');
});

test('parsing drops malformed entries, duplicates and anything past the cap', () => {
  const stored = JSON.stringify({ version: 1, presets: [
    { id: 'a', name: 'Ok', toolType: 'pen', color: '#111113', width: 3 },
    { id: 'a', name: 'Duplicate id', toolType: 'pen', color: '#111113', width: 3 },
    { id: 'b', name: 'Bad tool', toolType: 'eraser', color: '#111113', width: 3 },
    { id: 'c', name: 'Bad color', toolType: 'pen', color: 'javascript:alert(1)', width: 3 },
    { id: 'd', name: 'Bad width', toolType: 'pen', color: '#111113', width: Number.MAX_VALUE },
    { id: 'e', name: '', toolType: 'pen', color: '#111113', width: 3 },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `z${i}`, name: `Z${i}`, toolType: 'crayon', color: '#FF9500', width: 6 })),
  ] });

  const parsed = parsePresets(stored);

  assert.equal(parsed.length, PEN_PRESET_LIMIT);
  assert.equal(parsed[0].id, 'a');
  assert.deepEqual(parsed.slice(1).map((p) => p.id), Array.from({ length: PEN_PRESET_LIMIT - 1 }, (_, i) => `z${i}`));
  assert.deepEqual(parsePresets('not json'), []);
  assert.deepEqual(parsePresets(null), []);
});

test('store persists presets and a new store instance restores them in order', async () => {
  const storage = memoryStorage();
  const first = createPenPresetStore(storage);
  await first.add(pen, 'a', () => 'Black');
  await first.add(red, 'b', () => 'Red');
  await first.move('b', -1);
  await first.rename('a', 'Fine black');

  const relaunched = createPenPresetStore(storage);
  await relaunched.hydrate();

  assert.deepEqual(relaunched.getSnapshot().map((p) => [p.id, p.name]), [['b', 'Red'], ['a', 'Fine black']]);
  assert.equal(storage.data.get(PEN_PRESETS_KEY), serializePresets(relaunched.getSnapshot()));
});

test('mutations issued before hydration finishes build on the stored list', async () => {
  const storage = memoryStorage(serializePresets(listOf(pen)));
  const store = createPenPresetStore(storage);

  const result = await store.add(red, 'new', (current) => `Preset ${current.length}`);

  assert.equal(result.ok, true);
  assert.deepEqual(store.getSnapshot().map((p) => p.id), ['p0', 'new']);
});

test('a failed write leaves the visible list unchanged and reports a storage error', async () => {
  const storage = memoryStorage(serializePresets(listOf(pen)));
  const store = createPenPresetStore(storage);
  await store.hydrate();
  let notifications = 0;
  store.subscribe(() => { notifications += 1; });
  storage.failWrites = true;

  const result = await store.remove('p0');

  assert.deepEqual(result, { ok: false, reason: 'storage' });
  assert.deepEqual(store.getSnapshot().map((p) => p.id), ['p0']);
  assert.equal(notifications, 0);
});

test('concurrent mutations apply in call order', async () => {
  const store = createPenPresetStore(memoryStorage());

  await Promise.all([
    store.add(pen, 'a', () => 'A'),
    store.add(red, 'b', () => 'B'),
    store.add(marker, 'c', () => 'C'),
  ]);

  assert.deepEqual(store.getSnapshot().map((p) => p.id), ['a', 'b', 'c']);
});

test('a chisel highlighter preset keeps its tip; other tools never carry one', () => {
  const chisel = addPreset([], { ...marker, tip: 'chisel' }, 'c1', 'Chisel');
  assert.equal(chisel.ok, true);
  assert.equal(chisel.presets[0].tip, 'chisel');
  const penWithTip = addPreset([], { ...pen, tip: 'chisel' }, 'p1', 'Pen');
  assert.equal('tip' in penWithTip.presets[0], false);
  const round = addPreset([], { ...marker, tip: 'round' }, 'r1', 'Round');
  assert.equal('tip' in round.presets[0], false);
});

test('round and chisel highlighters with the same color and size are different presets', () => {
  const first = addPreset([], { ...marker, tip: 'chisel' }, 'c1', 'Chisel');
  const second = addPreset(first.presets, marker, 'r1', 'Round');
  assert.equal(second.ok, true);
  assert.equal(second.presets.length, 2);
  assert.equal(activePresetId(second.presets, { ...marker, tip: 'chisel' }), first.presets[0].id);
  assert.equal(activePresetId(second.presets, { ...marker, tip: 'round' }), second.presets[1].id);
});

test('presets saved before tips existed read as round, and unknown tips are dropped', () => {
  const parsed = parsePresets(JSON.stringify({ version: 1, presets: [
    { id: 'a', name: 'Old', ...marker },
    { id: 'b', name: 'Chisel', ...marker, width: 20, tip: 'chisel' },
    { id: 'c', name: 'Odd', ...marker, width: 22, tip: 'felt' },
    { id: 'd', name: 'Pen', ...pen, tip: 'chisel' },
  ] }));
  assert.deepEqual(parsed.map(preset => preset.tip), [undefined, 'chisel', undefined, undefined]);
  assert.equal(effectiveTip(parsed[0]), 'round');
  assert.equal(effectiveTip(parsed[3]), undefined);
  assert.equal(JSON.parse(serializePresets(parsed)).presets[1].tip, 'chisel');
});

test('an even-width pen preset is kept, matched and cycled apart from the pressure pen; other tools never carry it', () => {
  const pressure = addPreset([], pen, 'p1', 'Pressure');
  const both = addPreset(pressure.presets, { ...pen, evenWidth: true }, 'p2', 'Even');
  const marked = addPreset([], { ...marker, evenWidth: true }, 'm1', 'Marker');

  assert.equal(both.ok, true, 'the same pen with even width is a different preset');
  assert.equal('evenWidth' in both.presets[0], false);
  assert.equal(activePresetId(both.presets, { ...pen, evenWidth: true }), 'p2');
  assert.equal(activePresetId(both.presets, { ...pen, evenWidth: false }), 'p1');
  assert.equal(nextPreset(both.presets, pen).id, 'p2');
  assert.equal('evenWidth' in marked.presets[0], false);
  assert.deepEqual(parsePresets(serializePresets(both.presets)), both.presets);
});

test('presets saved before even width, or with a malformed value, stay pressure sensitive', () => {
  const stored = JSON.stringify({ version: 1, presets: [
    { id: 'a', name: 'Old', ...pen }, { id: 'b', name: 'Odd', ...pen, width: 9, evenWidth: 'yes' },
  ] });

  assert.deepEqual(parsePresets(stored).map(preset => 'evenWidth' in preset), [false, false]);
});
