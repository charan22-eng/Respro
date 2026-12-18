import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { benchmark, summarize } from '../scripts/merge-benchmark.js';

test('distinguish excluded references and unavailable forecasts from clean answers', () => {
  const stats = summarize([
    { reference: 'unavailable', predicted: 'clean' },
    { reference: 'clean', predicted: 'unavailable' },
    { reference: 'conflict', predicted: 'clean' },
    { reference: 'clean', predicted: 'conflict' },
  ]);
  assert.deepEqual(stats, { pairs: 4, scored: 2, excluded: 1, unavailable: 1, tp: 0, tn: 0,
    fp: 1, fn: 1, coverage: 0.6667, accuracy: 0, precision: 0, recall: 0, exactFileSets: 0 });
  assert.equal(summarize([]).accuracy, null);
});

test('recompute both published confusion matrices from unique historical merges', () => {
  const file = new URL('../../docs/merge-results.json', import.meta.url);
  const { rows, summary, overlapBaseline } = JSON.parse(readFileSync(file));
  assert.equal(new Set(rows.map(r => r.commit)).size, 100);
  assert.deepEqual(summarize(rows), summary);
  const { exactFileSets, ...baseline } = summarize(rows.map(r => ({ reference: r.reference, predicted: r.overlap })));
  assert.deepEqual(baseline, overlapBaseline);
  assert.equal(summary.exactFileSets, 16);
  assert.equal(baseline.fp, 11);
});

test('replay parents before conflict resolution and leave source edits intact', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'respro-history-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim();
  const file = join(cwd, 'message.txt');
  function commit(text) {
    writeFileSync(file, text + '\n');
    git('add', 'message.txt');
    git('commit', '-qm', text);
  }
  git('init', '-q', '-b', 'main');
  commit('shared');
  git('switch', '-qc', 'topic');
  commit('topic');
  git('switch', '-q', 'main');
  commit('base');
  git('merge', '-q', '-s', 'ours', 'topic', '-m', 'resolved');
  writeFileSync(file, 'uncommitted');
  const report = await benchmark(cwd, git('rev-parse', 'HEAD'), 1);
  assert.equal(report.summary.tp, 1);
  assert.equal(report.summary.exactFileSets, 1);
  assert.equal(report.overlapBaseline.tp, 1);
  assert.equal(readFileSync(file, 'utf8'), 'uncommitted');
});
