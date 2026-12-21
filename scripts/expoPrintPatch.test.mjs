// The Android PDF export prints through expo-print's WebView. Without the
// postinstall patch a collected WebView or a lost renderer leaves
// printToFileAsync pending forever, which blocks the export and Auto-save PDFs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const script = path.join(root, 'scripts/android/fix-expo-print-webview.mjs');
const relative = 'node_modules/expo-print/android/src/main/java/expo/modules/print/PrintPDFRenderTask.kt';

/** A project directory holding `source` as expo-print's render task. */
async function project(t, source) {
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'opennotes-expo-print-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.dirname(path.join(dir, relative)), { recursive: true });
  await fs.writeFile(path.join(dir, relative), source);
  return dir;
}

const patch = dir => execFileSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
// expo-print 15.0.8 (MIT) as published. The installed copy is already patched by postinstall.
const original = () => readFileSync(path.join(root, 'scripts/fixtures/expo-print-15.0.8-PrintPDFRenderTask.kt'), 'utf8');

test('every way a print can end settles the task once and releases it', async t => {
  const dir = await project(t, original());

  patch(dir);

  const patched = await fs.readFile(path.join(dir, relative), 'utf8');
  assert.match(patched, /active\.add\(this\)/, 'the task holds itself while rendering');
  assert.match(patched, /override fun onRenderProcessGone[\s\S]*?settle \{ callbacks\.onRenderError\(PdfWriteException\(\)\) \}[\s\S]*?return true/,
    'a lost renderer is reported as an error');
  assert.match(patched, /if \(settled \|\| layoutStarted\) return/, 'a repeated page load does not lay out twice');
  const unguarded = patched.split('\n').filter(line => /callbacks\.onRender(Finished|Error)\(/.test(line) && !line.includes('settle {'));
  assert.deepEqual(unguarded, [], 'no outcome is reported outside settle');
  assert.equal((patched.match(/settle \{/g) ?? []).length, 4);
});

test('the patch is applied once and refuses an expo-print it does not recognize', async t => {
  const dir = await project(t, original());
  patch(dir);
  const once = await fs.readFile(path.join(dir, relative), 'utf8');

  patch(dir);

  assert.equal(await fs.readFile(path.join(dir, relative), 'utf8'), once);
  const changed = await project(t, original().replace('callbacks.onRenderFinished(document, outputFile, numberOfPages)', 'finish()'));
  assert.throws(() => patch(changed), /recheck the WebView lifetime patch/);
});
