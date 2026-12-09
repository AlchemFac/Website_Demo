import { createServer } from 'node:net';
import lighthouse from 'lighthouse';
import { launchBrowser } from '../lib/browser.mjs';
import policy from '../delivery.config.mjs';
import { issue } from '../lib/report.mjs';

export function median(values) {
  if (!values.length || values.some((value) => !Number.isFinite(value)))
    throw new Error('No valid measurements');
  const sorted = [...values].sort((a, b) => a - b),
    middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}
async function freePort() {
  const socket = createServer();
  await new Promise((done) => socket.listen(0, '127.0.0.1', done));
  const port = socket.address().port;
  await new Promise((done) => socket.close(done));
  return port;
}
export async function performanceReport(base, options = {}) {
  const paths = options.paths || policy.performance.paths,
    runs = options.runs ?? policy.performance.runs;
  if (!Number.isInteger(runs) || runs < 1 || runs > 5)
    throw new Error('Choose one to five performance runs');
  const port = await freePort();
  const browser = await launchBrowser({
    args: [
      `--remote-debugging-port=${port}`,
      '--remote-debugging-address=127.0.0.1',
    ],
  });
  const issues = [],
    results = [];
  let version;
  try {
    for (const path of paths) {
      const scores = [],
        lcp = [],
        cls = [],
        tbt = [];
      if (!/^\/(?!\/)/.test(path) || /[?#]/.test(path))
        throw new Error('Choose local page paths');
      for (let n = 0; n < runs; n++) {
        const result = await lighthouse(new URL(path, base).href, {
          port,
          logLevel: 'silent',
          output: 'json',
          onlyCategories: ['performance'],
          formFactor: 'mobile',
        });
        const score = result?.lhr.categories.performance.score;
        if (typeof score !== 'number' || result.lhr.runtimeError)
          throw new Error('Lighthouse audit failed');
        version = result.lhr.lighthouseVersion;
        scores.push(Math.round(score * 100));
        lcp.push(result.lhr.audits['largest-contentful-paint'].numericValue);
        cls.push(result.lhr.audits['cumulative-layout-shift'].numericValue);
        tbt.push(result.lhr.audits['total-blocking-time'].numericValue);
      }
      const sample = {
        path,
        runs,
        performanceMedian: median(scores),
        lcpMs: median(lcp),
        cls: median(cls),
        tbtMs: median(tbt),
      };
      results.push(sample);
      if (
        policy.performance.minimumScore !== null &&
        sample.performanceMedian < policy.performance.minimumScore
      )
        issues.push(
          issue(
            'error',
            'performance.budget',
            'A measured mobile median is below the approved budget.',
          ),
        );
    }
    if (policy.performance.minimumScore === null)
      issues.push(
        issue(
          'warning',
          'performance.baseline',
          'No performance budget is approved. These are local simulated mobile measurements, not field data or guaranteed scores.',
        ),
      );
    return {
      issues,
      measurements: results,
      environment: {
        node: process.version,
        chrome: browser.version(),
        lighthouse: version,
        formFactor: 'mobile',
        throttling: 'simulated',
      },
    };
  } finally {
    await browser.close();
  }
}
