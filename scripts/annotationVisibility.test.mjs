import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.transpileModule(
  readFileSync(new URL('../src/notebookTools/annotationVisibility.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

/** Loads a fresh copy of the module over a fake AsyncStorage whose first read can be held. */
function load(initial = null) {
  const storage = new Map(initial === null ? [] : [['@notebook-annotations-hidden-v1', initial]]);
  let releaseRead;
  const readGate = new Promise((resolve) => { releaseRead = resolve; });
  const alerts = [];
  const exports = {};
  vm.runInNewContext(source, {
    exports,
    __DEV__: false,
    require(name) {
      if (name === '@react-native-async-storage/async-storage') return { default: {
        getItem: async (key) => { await readGate; return storage.get(key) ?? null; },
        setItem: async (key, value) => { storage.set(key, value); },
      } };
      // The hook reads the external store synchronously; effects are not needed here.
      if (name === 'react') return { useEffect: () => {}, useSyncExternalStore: (_subscribe, snapshot) => snapshot() };
      if (name === 'react-native') return { Alert: { alert: (...args) => alerts.push(args) } };
      if (name === '../i18n') return { t: { annotations: { title: 'Annotations' }, common: { pleaseTryAgain: 'Try again' } } };
      throw new Error('Unexpected import: ' + name);
    },
  });
  const stored = () => JSON.parse(storage.get('@notebook-annotations-hidden-v1') ?? '[]').sort();
  return { ...exports, releaseRead, stored, alerts };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('hiding is per notebook, persists, and only applies to PDF notebooks', async () => {
  const store = load('[]');
  store.releaseRead();
  await store.forgetAnnotationVisibility('warm-up');
  store.setAnnotationsHidden('pdf-a', true);
  await settle();
  assert.equal(store.useAnnotationsHidden('pdf-a', true), true);
  assert.equal(store.useAnnotationsHidden('pdf-b', true), false);
  assert.equal(store.useAnnotationsHidden('pdf-a', false), false, 'a non-PDF notebook never hides annotations');
  assert.deepEqual(store.stored(), ['pdf-a']);
  store.setAnnotationsHidden('pdf-a', false);
  await settle();
  assert.deepEqual(store.stored(), []);
});

test('a toggle made before the stored set loads is merged with it, not overwritten', async () => {
  const store = load(JSON.stringify(['old-1', 'old-2']));
  store.setAnnotationsHidden('new', true);
  store.setAnnotationsHidden('old-2', false);
  store.releaseRead();
  await settle();
  await settle();
  assert.deepEqual(store.stored(), ['new', 'old-1']);
  assert.equal(store.useAnnotationsHidden('old-1', true), true);
  assert.equal(store.useAnnotationsHidden('old-2', true), false);
});

test('deleting a notebook forgets its entry; corrupt storage starts with everything visible', async () => {
  const store = load(JSON.stringify(['gone', 'kept']));
  store.releaseRead();
  await store.forgetAnnotationVisibility('gone');
  assert.deepEqual(store.stored(), ['kept']);

  const corrupt = load('{not json');
  corrupt.releaseRead();
  await corrupt.forgetAnnotationVisibility('anything');
  assert.equal(corrupt.useAnnotationsHidden('anything', true), false);
  corrupt.setAnnotationsHidden('x', true);
  await settle();
  assert.deepEqual(corrupt.stored(), ['x']);
  assert.deepEqual(corrupt.alerts, []);
});
