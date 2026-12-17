import { currentForecast, eligiblePeer, sameRevision } from './forecastCoverage.js';
import { createHash } from 'node:crypto';
import { config } from '../config.js';
import { githubData, githubRepoPath } from './githubClient.js';
import { fetchPages, normalizePull } from './githubService.js';
import { simulatePullMerge } from './mergeSimulationService.js';
import { audit, listRecords, readRecord, saveRecord, readSnapshot } from './repositoryStore.js';
import { assertLease, enqueue } from './jobQueue.js';
import { broadcast } from './sseService.js';
import { HttpError } from './http.js';
import { slackDestination } from './integrationService.js';

const DAY = 86400000;

export function storePull(pr, db) {
  const time = Date.parse(pr.updatedAt) || Date.now();
  return saveRecord('pull', String(pr.number), pr, db, time);
}

export function validNumber(value) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new HttpError(400, 'INVALID_PULL_REQUEST', 'Choose a valid GitHub pull request.');
  return number;
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export async function queueRisk(repository, pr, unique = pr.headSha + ':' + pr.baseSha, db) {
  if (pr.state !== 'open' || pr.isDraft || !pr.headSha || !pr.baseSha) return null;
  return enqueue(repository.key, 'pr-risk', pr.number + ':' + unique, { number: pr.number }, { db });
}

async function pullFiles(repo, pr, signal, progress) {
  const previous = await readRecord('pull-files', String(pr.number));
  if (sameRevision(pr, previous)) return previous;
  const result = await fetchPages(githubRepoPath(repo.owner, repo.name) + '/pulls/' + validNumber(pr.number) + '/files', repo.token, { maxPages: 2, signal });
  const files = [...new Set(result.items.flatMap(file => [file.filename, file.previous_filename]).filter(Boolean))];
  const value = { files, headSha: pr.headSha, baseSha: pr.baseSha, sampled: result.partial };
  if (progress) await progress();
  await saveRecord('pull-files', String(pr.number), value);
  return value;
}

export async function publishRisk(repo, risk, signal, job) {
  const settings = await readRecord('settings', 'workspace');
  if (!settings?.publishChecks || !repo.installationId) return;
  const path = githubRepoPath(repo.owner, repo.name);
  const name = 'respro merge forecast';
  const externalId = digest([repo.key, risk.number, risk.baseSha, risk.headSha, 'forecast-v1']);
  const request = { token: repo.token, signal };
  const current = await githubData(path + '/pulls/' + risk.number, request);
  if (current.state !== 'open' || current.head.sha !== risk.headSha || current.base.sha !== risk.baseSha) return;
  const result = await githubData(path + '/commits/' + risk.headSha + '/check-runs?' + new URLSearchParams({ check_name: name, filter: 'all', per_page: '100' }), request);
  const existing = result.check_runs?.find(check => check.external_id === externalId && check.name === name);
  const summary = [
    'Deterministic merge test at the recorded base and head: ' + risk.mergeState + '.',
    'Other open pull requests sharing files: ' + risk.overlaps.map(item => '#' + item.number).join(', ') + '.',
    risk.coverage === 'partial' ? 'The overlap scan covered a sample of open pull requests.' : 'The overlap scan covered the listed candidate pull requests.',
  ].join('\n');
  await assertLease(job);
  const payload = {
    status: 'completed', conclusion: 'neutral',
    details_url: config.publicUrl + '/?' + new URLSearchParams({ repo: repo.owner + '/' + repo.name, view: 'team' }),
    output: { title: 'Advisory merge forecast', summary },
  };
  if (existing) {
    await githubData(path + '/check-runs/' + String(existing.id), { ...request, method: 'PATCH', body: payload });
  } else {
    await githubData(path + '/check-runs', { ...request, method: 'POST', body: { ...payload, name, external_id: externalId, head_sha: risk.headSha } });
  }
}

export async function runRisk(repo, number, signal, job) {
  const path = githubRepoPath(repo.owner, repo.name);
  const live = await githubData(path + '/pulls/' + validNumber(number), { token: repo.token, signal });
  const pr = normalizePull(live);
  await storePull(pr);
  if (pr.state !== 'open' || pr.isDraft) return;

  const files = await pullFiles(repo, pr, signal, () => assertLease(job));
  const candidates = (await listRecords('pull', 120))
    .filter(candidate => eligiblePeer(pr, candidate));
  const overlaps = [];
  const scannedPeers = [];
  const changed = new Set(files.files);
  let partial = files.sampled || candidates.length > 6;
  for (const candidate of candidates.slice(0, 6)) {
    try {
      const other = await pullFiles(repo, candidate, signal, () => assertLease(job));
      partial ||= other.sampled;
      const touching = other.files.filter(filename => changed.has(filename));
      scannedPeers.push({ number: candidate.number, baseSha: candidate.baseSha, headSha: candidate.headSha });
      if (touching.length > 12) partial = true;
      if (touching.length) overlaps.push({ number: candidate.number, author: candidate.author, headSha: candidate.headSha, files: touching.slice(0, 12) });
    } catch (error) {
      if (signal.aborted || [429, 503].includes(error.status)) throw error;
      partial = true;
    }
  }
  const merge = await simulatePullMerge(repo, pr, repo.token, signal);
  if (merge.state === 'unavailable' || merge.state === 'stale') partial = true;
  await assertLease(job);
  const risk = {
    number: pr.number, title: pr.title, author: pr.author, baseSha: pr.baseSha, headSha: pr.headSha,
    baseBranch: pr.baseBranch, scannedPeers,
    mergeState: merge.state, conflictedFiles: merge.files, overlaps, coverage: partial ? 'partial' : 'current',
    checkedAt: new Date().toISOString(),
    fingerprint: digest([pr.number, pr.baseSha, pr.headSha, overlaps.map(item => [item.number, item.headSha])]),
  };
  await saveRecord('pr-risk', String(pr.number), risk);
  await broadcast(null, null, 'team_updated', { pull: pr.number });
  if (risk.mergeState !== 'stale') await publishRisk(repo, risk, signal, job);
}

function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return Math.round(sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)] / 60000);
}

export async function teamReport(repository) {
  const since = Date.now() - 30 * DAY;
  const snapshot = await readSnapshot();
  const [pulls, risks, reviews, deployment, settings] = await Promise.all([
    listRecords('pull', 500), listRecords('pr-risk', 100), listRecords('review', 500),
    listRecords('deployment', 500, since), readRecord('settings', 'workspace'),
  ]);
  const combined = new Map(pulls.map(pr => [pr.number, pr]));
  for (const pr of snapshot?.repoData?.pullRequests || []) {
    if (!combined.has(pr.number) || Date.parse(pr.updatedAt) > Date.parse(combined.get(pr.number).updatedAt)) combined.set(pr.number, { ...pr, state: 'open' });
  }
  const riskByPr = new Map(risks.map(risk => [risk.number, risk]));
  const reviewByPr = new Map(reviews.map(review => [review.number, review]));
  const open = [...combined.values()].filter(pr => pr.state === 'open').map(pr => {
    const risk = riskByPr.get(pr.number);
    const forecast = currentForecast(pr, risk, combined);
    const hoursOpen = Math.max(0, Math.floor((Date.now() - Date.parse(pr.createdAt)) / 3600000));
    return {
      ...pr, hoursOpen, forecast, reviewedAt: reviewByPr.get(pr.number)?.firstReviewAt,
      url: repository.url + '/pull/' + pr.number,
    };
  }).sort((a, b) => (b.forecast?.mergeState === 'conflict') - (a.forecast?.mergeState === 'conflict') || b.hoursOpen - a.hoursOpen);
  const windowPulls = [...combined.values()].filter(pr => Date.parse(pr.createdAt) >= since || Date.parse(pr.mergedAt) >= since);
  const samples = key => windowPulls.flatMap(pr => {
    const end = key === 'review' ? reviewByPr.get(pr.number)?.firstReviewAt : pr.mergedAt;
    const duration = Date.parse(end) - Date.parse(pr.createdAt);
    return Number.isFinite(duration) && duration >= 0 ? [duration] : [];
  });
  const metric = values => ({ median: percentile(values, 0.5), p90: percentile(values, 0.9), samples: values.length });
  return {
    open: open.slice(0, 100),
    metrics: {
      windowDays: 30, coverage: 'observed_github_events_and_recent_pull_requests',
      firstReview: metric(samples('review')), merge: metric(samples('merge')),
      merged: windowPulls.filter(pr => Date.parse(pr.mergedAt) >= since).length,
      productionDeployments: deployment.filter(item => item.state === 'success').length,
    },
    settings: settings || { publishChecks: false, indexCode: false, digestEnabled: false, digestHourUtc: 14 },
  };
}

export function formatDigest(report) {
  const next = report.open.filter(pr => pr.forecast?.mergeState === 'conflict' || (!pr.reviewedAt && pr.hoursOpen >= 24)).slice(0, 8);
  return [
    'respro GitHub review digest',
    ...next.map(pr => '#' + pr.number + ' · ' + (pr.forecast?.mergeState === 'conflict' ? 'Merge conflict' : 'Waiting for review') + ' · ' + pr.url),
    ...(!next.length ? ['No confirmed conflicts or PRs waiting over 24 hours for review.'] : []),
  ].join('\n');
}

export async function deliverDigest(repository, job, signal) {
  const destination = slackDestination(repository);
  if (!destination) {
    throw new HttpError(409, 'SLACK_UNCONFIGURED', 'A valid Slack webhook is required.');
  }
  if (!(await readRecord('settings', 'workspace'))?.digestEnabled) return;
  const identity = job.payload.date;
  const prior = await readRecord('digest', identity);
  if (prior && prior.state !== 'retry') return;
  await assertLease(job);
  await saveRecord('digest', identity, { state: 'sending' });
  let response;
  try {
    response = await fetch(destination, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: formatDigest(await teamReport(repository)), unfurl_links: false, unfurl_media: false, mrkdwn: false }),
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    });
  } catch {
    await saveRecord('digest', identity, { state: 'unknown' });
    throw new HttpError(409, 'SLACK_DELIVERY_UNKNOWN', 'Slack did not confirm the delivery.');
  }
  if (response.status === 429) {
    await saveRecord('digest', identity, { state: 'retry' });
    throw new HttpError(429, 'SLACK_RATE_LIMIT', 'Slack is rate limiting deliveries.', { retryAfter: Number(response.headers.get('retry-after')) || 60 });
  }
  await saveRecord('digest', identity, { state: response.ok ? 'sent' : 'failed' });
  if (!response.ok) throw new HttpError(409, 'SLACK_DELIVERY_FAILED', 'Slack rejected the digest.');
  await audit('digest.sent', null, { date: identity });
}
