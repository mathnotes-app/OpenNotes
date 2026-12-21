import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const STALL_LIMIT_MS = 100;
const FRAME_BUDGET_MS = 16.7;

// The taps testDensePagesAndKeyboardInteractionAudit times, in order, three
// times over. Keep this in step with NotebookStallUITests.swift.
const PAGE_CYCLE = ['open Pages', 'close Pages', 'open page popover', 'focus page field', 'type a digit', 'close page popover'];
const SCENARIOS = [
  { name: 'testDensePagesAndKeyboardInteractionAudit', gesture: false,
    windows: [1, 2, 3].flatMap(cycle => PAGE_CYCLE.map(tap => `${cycle}: ${tap}`)) },
  { name: 'testDensePanZoomInteractionAudit', gesture: true, windows: ['pan and zoom'] },
  { name: 'testDenseWritingDuringAutosaveInteractionAudit', gesture: true, windows: ['write and undo'] },
];

function isComplete(report, needsInkFrames) {
  const { mainQueueDelayMs: delay, renderMs: render, renderFrameCount: frames } = report;
  return report.completed === true && report.initialLoadPresented === true && Boolean(delay) && Boolean(render) &&
    Number.isFinite(delay.count) && delay.count >= 20 && Number.isFinite(delay.max) &&
    Number.isFinite(report.mainQueueStallCount) &&
    Number.isFinite(render.count) && render.count === frames && (!needsInkFrames || frames >= 1) &&
    Number.isFinite(render.max) && Number.isFinite(render.p95);
}

function reportViolations(report, gesture) {
  const { mainQueueDelayMs: delay, renderMs: render } = report;
  const interaction = report.phase === 'interaction';
  if (!isComplete(report, !interaction || gesture)) return ['Incomplete native timing evidence'];
  const violations = [];
  if (delay.max >= STALL_LIMIT_MS || report.mainQueueStallCount !== 0)
    violations.push(`Main-thread stall exceeded ${STALL_LIMIT_MS} ms: ${delay.max} ms, ${report.mainQueueStallCount} stalled probes`);
  if (render.max >= STALL_LIMIT_MS)
    violations.push(`Rendering stall exceeded ${STALL_LIMIT_MS} ms: ${render.max} ms`);
  if (interaction && gesture && render.p95 > FRAME_BUDGET_MS)
    violations.push(`Native gesture rendering exceeded the 60 Hz frame budget: p95 ${render.p95} ms over ${FRAME_BUDGET_MS} ms`);
  return violations;
}

/**
 * Checks every window of every scenario; one bad window never hides another.
 * Reports must be in recording order, which is what names each window's tap.
 */
export function evaluateCanvasAudit(reports) {
  const results = [];
  const violations = [];
  for (const { name: scenario, gesture, windows } of SCENARIOS) {
    const matching = reports.filter(report => typeof report.scenario === 'string' && report.scenario.includes(scenario));
    const startups = matching.filter(report => report.phase === 'startup');
    const interactions = matching.filter(report => report.phase === 'interaction');
    if (matching.length !== startups.length + interactions.length)
      violations.push(`${scenario}: Incomplete native timing evidence: unknown recording phase`);
    if (!startups.length) violations.push(`${scenario}: Missing native startup recording`);
    if (interactions.length !== windows.length)
      violations.push(`${scenario}: Missing native interaction recordings or extra ones: expected ${windows.length}, found ${interactions.length}`);
    // With a different count, a position no longer says which tap was timed.
    const named = interactions.length === windows.length;
    const evaluate = (report, window) => {
      const found = reportViolations(report, gesture);
      results.push({ scenario, window, frames: report.renderFrameCount, mainDelayMaxMs: report.mainQueueDelayMs?.max,
        stalls: report.mainQueueStallCount, renderP95Ms: report.renderMs?.p95, renderMaxMs: report.renderMs?.max,
        pass: found.length === 0 });
      violations.push(...found.map(violation => `${scenario} [${window}]: ${violation}`));
    };
    startups.forEach(report => evaluate(report, 'startup'));
    interactions.forEach((report, index) => evaluate(report, named ? windows[index] : `interaction ${index + 1}`));
  }
  return { results, violations };
}

/** Interaction delays per scenario, the figures to compare between runs. */
export function summarizeCanvasAudit(results) {
  return SCENARIOS.map(({ name: scenario }) => {
    const delays = results.filter(result => result.scenario === scenario && result.window !== 'startup')
      .map(result => result.mainDelayMaxMs).filter(Number.isFinite).sort((a, b) => a - b);
    const middle = delays.length / 2;
    return { scenario, windows: delays.length,
      medianMs: delays.length ? Number(((delays[Math.ceil(middle) - 1] + delays[Math.floor(middle)]) / 2).toFixed(2)) : null,
      maxMs: delays.length ? delays[delays.length - 1] : null,
      overLimit: delays.filter(delay => delay >= STALL_LIMIT_MS).length };
  });
}

export function verifyCanvasAudit(reports) {
  const { results, violations } = evaluateCanvasAudit(reports);
  results.forEach(result => console.log(JSON.stringify(result)));
  summarizeCanvasAudit(results).forEach(summary => console.log(`Summary ${JSON.stringify(summary)}`));
  if (violations.length)
    throw new Error(`${violations.length} canvas audit violation(s):\n${violations.map(violation => `- ${violation}`).join('\n')}`);
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = process.argv[2];
  if (!directory) throw new Error('Usage: verify-canvas-audit.mjs REPORT_DIRECTORY');
  // The collector prefixes names with the recording time, so name order is recording order.
  const reports = fs.readdirSync(directory).filter(name => name.endsWith('.json')).sort()
    .map(name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')));
  try {
    verifyCanvasAudit(reports);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
