import test from 'node:test';
import assert from 'node:assert/strict';
import { currentForecast, sameRevision } from '../services/forecastCoverage.js';

const pr = { number: 1, state: 'open', baseBranch: 'main', baseSha: 'a', headSha: 'b' };
const peer = { ...pr, number: 2, headSha: 'c' };
const risk = {
  ...pr, coverage: 'current', mergeState: 'conflict', conflictedFiles: ['config.js'],
  scannedPeers: [peer], overlaps: [{ number: 2, headSha: 'c', files: ['shared.js'] }],
};
const index = (...items) => new Map([pr, ...items].map(item => [item.number, item]));

test('unchanged peers retain results and sampling limits', () => {
  assert.deepEqual(currentForecast(pr, risk, index(peer)), risk);
  assert.equal(currentForecast(pr, { ...risk, coverage: 'partial' }, index(peer)).coverage, 'partial');
});

for (const change of [{ state: 'closed' }, { isDraft: true }, { baseBranch: 'dev' },
  { headSha: 'd' }, { baseSha: 'e' }]) {
  test('drop stale overlap but retain direct conflict for ' + JSON.stringify(change), () => {
    const result = currentForecast(pr, risk, index({ ...peer, ...change }));
    assert.deepEqual(result.overlaps, []);
    assert.deepEqual(result.conflictedFiles, ['config.js']);
    assert.equal(result.coverage, 'partial');
    assert.equal(risk.overlaps.length, 1);
  });
}

test('new, removed, legacy and previously disjoint peers cannot give a false all-clear', () => {
  const clean = { ...risk, overlaps: [] };
  for (const pulls of [index(), index(peer, { ...peer, number: 3 }), index({ ...peer, headSha: 'x' })]) {
    assert.equal(currentForecast(pr, clean, pulls).coverage, 'partial');
  }
  assert.equal(currentForecast(pr, { ...risk, scannedPeers: undefined }, index(peer)).coverage, 'partial');
});

test('changing either commit invalidates the file cache and direct simulation', () => {
  for (const changed of [{ ...pr, headSha: 'd' }, { ...pr, baseSha: 'd' }]) {
    assert.equal(sameRevision(changed, pr), false);
    assert.equal(currentForecast(changed, risk, index(peer)), null);
  }
  assert.equal(sameRevision(pr, { sha: pr.headSha }), false);
});
