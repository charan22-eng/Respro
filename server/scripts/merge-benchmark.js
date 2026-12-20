import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectMerge } from '../services/mergeSimulationService.js';

export function summarize(rows) {
  let tp = 0, tn = 0, fp = 0, fn = 0, excluded = 0, unavailable = 0, exactFileSets = 0;
  const known = new Set(['clean', 'conflict']);
  for (const { reference, predicted, filesMatch } of rows) {
    if (!known.has(reference)) { excluded++; continue; }
    if (!known.has(predicted)) { unavailable++; continue; }
    if (reference === 'conflict') {
      if (predicted === 'conflict') { tp++; if (filesMatch) exactFileSets++; }
      else fn++;
    } else if (predicted === 'conflict') fp++;
    else tn++;
  }
  const ratio = (n, d) => d ? +(n / d).toFixed(4) : null;
  const scored = tp + tn + fp + fn;
  return { pairs: rows.length, scored, excluded, unavailable, tp, tn, fp, fn,
    coverage: ratio(scored, rows.length - excluded), accuracy: ratio(tp + tn, scored),
    precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn), exactFileSets };
}

export function latency(rows) {
  const times = rows.map(row => row.inspectMs).sort((a, b) => a - b);
  if (!times.length || times.some(t => !Number.isFinite(t) || t < 0))
    throw new Error('Expected non-negative merge timings');
  const percentile = q => times[Math.ceil(q * times.length) - 1];
  return { count: times.length, p50: percentile(0.5), p95: percentile(0.95), max: times.at(-1) };
}

function compareOverlap(rows, git) {
  const paths = (a, b) => git('diff', '--no-ext-diff', '--no-textconv', '--no-renames',
    '--name-only', '-z', '--merge-base', a, b, '--').split('\0').filter(Boolean);
  for (const row of rows) {
    const left = new Set(paths(row.head, row.base));
    row.overlap = paths(row.base, row.head).some(file => left.has(file)) ? 'conflict' : 'clean';
  }
  const { exactFileSets, ...baseline } = summarize(rows.map(({ reference, overlap }) => ({ reference, predicted: overlap })));
  return baseline;
}

export async function benchmark(source, revision, limit) {
  if (!/^[0-9a-f]{40}$/.test(revision) || !Number.isInteger(limit) || limit < 1 || limit > 1000)
    throw new Error('Supply a full SHA and a sample size from 1 to 1000.');
  const cwd = mkdtempSync(join(tmpdir(), 'respro-replay-'));
  // Work only in a disposable local clone. Do not inherit user hooks or merge drivers.
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=' + join(cwd, '.git', 'disabled-hooks'),
    '-c', 'core.autocrlf=false', '-c', 'user.name=Replay', '-c', 'user.email=replay@example.invalid', ...args],
    { cwd, windowsHide: true, encoding: 'utf8', timeout: 30000, stdio: ['ignore','pipe','pipe'],
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
        GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
        GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'file' } });
  try {
    git('clone', '--shared', '--no-checkout', '--', resolve(source), '.');
    const pairs = git('rev-list', '--topo-order', '--parents', '--min-parents=2', '--max-parents=2',
      '--max-count=' + limit, revision).trim().split('\n').filter(Boolean);
    if (!pairs.length) throw new Error('No two-parent merges in the supplied history.');
    const rows = [];
    for (const pair of pairs) {
      const [commit, base, head] = pair.split(' ');
      git('checkout', '--force', '--detach', base);
      const start = performance.now();
      const forecast = await inspectMerge(cwd, base, head);
      const inspectMs = +(performance.now() - start).toFixed(3);
      let reference = 'clean', conflicts = [];
      try {
        git('merge', '--no-commit', '--no-ff', head);
      } catch (error) {
        conflicts = git('diff', '--name-only', '--diff-filter=U', '-z').split('\0').filter(Boolean);
        reference = error.status === 1 && conflicts.length ? 'conflict' : 'unavailable';
      }
      rows.push({ commit, base, head, inspectMs, reference, predicted: forecast.state,
        filesMatch: JSON.stringify(conflicts.sort()) === JSON.stringify([...forecast.files].sort()) });
      git('reset', '--hard', base);
    }
    return { revision, git: git('--version').trim(), platform: process.platform,
      latencyMs: latency(rows), summary: summarize(rows), overlapBaseline: compareOverlap(rows, git), rows };
  } finally {
    rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , source, revision, limit = '100'] = process.argv;
  const result = await benchmark(source, revision, Number(limit));
  console.log(JSON.stringify(result, null, 2));
  if (result.summary.scored !== result.rows.length || result.summary.accuracy !== 1) process.exitCode = 1;
}
