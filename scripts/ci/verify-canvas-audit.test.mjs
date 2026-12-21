import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCanvasAudit, summarizeCanvasAudit, verifyCanvasAudit } from './verify-canvas-audit.mjs';
const names = ['testDensePagesAndKeyboardInteractionAudit', 'testDensePanZoomInteractionAudit',
  'testDenseWritingDuringAutosaveInteractionAudit'];
const report = (scenario, phase) => ({scenario, phase, completed: true, initialLoadPresented: true,
  renderFrameCount: 60, mainQueueDelayMs: {count: 100, max: 2}, mainQueueStallCount: 0,
  renderMs: {count: 60, max: 12, p95: 8}});
const recordings = () => names.flatMap(scenario => [report(scenario, 'startup'),
  ...Array.from({length: scenario.includes('PagesAndKeyboard') ? 18 : 1}, () => report(scenario, 'interaction'))]);
const pan = reports => reports.find(r => r.scenario === names[1] && r.phase === 'interaction');
test('requires complete startup and every interaction window, including confirmed first presentation', () => {
  assert.throws(() => verifyCanvasAudit([]), /Missing native/);
  const reports = recordings();
  reports.splice(1, 1);
  assert.throws(() => verifyCanvasAudit(reports), /Missing native/);
  const unpresented = recordings();
  unpresented[0].initialLoadPresented = false;
  assert.throws(() => verifyCanvasAudit(unpresented), /Incomplete/);
  const cancelled = recordings();
  cancelled[0].completed = false;
  assert.throws(() => verifyCanvasAudit(cancelled), /Incomplete/);
});
test('rejects stalls and slow pan/zoom rendering even when UI assertions passed', () => {
  const stalled = recordings();
  stalled[0].mainQueueStallCount = 1;
  assert.throws(() => verifyCanvasAudit(stalled), /stall exceeded/);
  const delayed = recordings();
  delayed[0].mainQueueDelayMs.max = 101;
  assert.throws(() => verifyCanvasAudit(delayed), /stall exceeded/);
  const slow = recordings();
  pan(slow).renderMs = {count: 60, max: 40, p95: 25};
  assert.throws(() => verifyCanvasAudit(slow), /frame budget/);
  const slowWriting = recordings();
  slowWriting.at(-1).renderMs = {count: 60, max: 40, p95: 25};
  assert.throws(() => verifyCanvasAudit(slowWriting), /frame budget/);
});
test('accepts measured UI-only windows without inventing ink frames', () => {
  const reports = recordings();
  for (const r of reports.filter(r => r.scenario === names[0] && r.phase === 'interaction')) {
    r.renderFrameCount = 0;
    r.renderMs = {count: 0, max: 0, p95: 0};
  }
  assert.equal(verifyCanvasAudit(reports).length, 23);
});
test('evaluates every scenario and window, then lists all violations by tap', () => {
  const reports = recordings();
  const pages = reports.filter(r => r.scenario === names[0] && r.phase === 'interaction');
  pages[3].mainQueueDelayMs.max = 480;
  pages[17].mainQueueDelayMs.max = 151;
  pan(reports).renderMs = {count: 60, max: 40, p95: 18.4};
  reports.at(-1).mainQueueDelayMs.max = 199;
  const { results, violations } = evaluateCanvasAudit(reports);
  assert.equal(results.length, 23);
  assert.equal(results.filter(result => !result.pass).length, 4);
  assert.match(violations[0], /1: focus page field.*480 ms/);
  assert.match(violations[1], /3: close page popover.*151 ms/);
  assert.match(violations[2], /PanZoom.*p95 18\.4 ms/);
  assert.match(violations[3], /Writing.*199 ms/);
  assert.throws(() => verifyCanvasAudit(reports), error => violations.every(violation => error.message.includes(violation)));
});
test('reports missing and incomplete recordings without hiding the other scenarios', () => {
  const reports = recordings().filter(r => r.scenario !== names[1]);
  reports.find(r => r.scenario === names[0] && r.phase === 'interaction').mainQueueDelayMs = undefined;
  reports.at(-1).mainQueueStallCount = 2;
  const { violations } = evaluateCanvasAudit(reports);
  assert.equal(violations.length, 4);
  assert.match(violations[0], /1: open Pages.*Incomplete/);
  assert.match(violations[1], /PanZoom.*Missing native startup/);
  assert.match(violations[2], /PanZoom.*expected 1, found 0/);
  assert.match(violations[3], /Writing.*2 stalled probes/);
});
test('summarizes interaction delays as median, maximum and count over the limit', () => {
  const reports = recordings();
  reports.filter(r => r.scenario === names[0] && r.phase === 'interaction')
    .forEach((r, index) => { r.mainQueueDelayMs.max = (index + 1) * 10; });
  const [pages, panZoom] = summarizeCanvasAudit(evaluateCanvasAudit(reports).results);
  assert.deepEqual(pages, {scenario: names[0], windows: 18, medianMs: 95, maxMs: 180, overLimit: 9});
  assert.deepEqual(panZoom, {scenario: names[1], windows: 1, medianMs: 2, maxMs: 2, overLimit: 0});
});
