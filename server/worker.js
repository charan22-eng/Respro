
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import './config.js';
import { closeDb, getDb } from './services/db.js';
import { advanceLinkedTasks, reconcileDeadlines } from './services/boardService.js';
import { analyzeCommit } from './services/commitAnalyzerService.js';
import { fetchPages, fetchRepoData, normalizePull } from './services/githubService.js';
import { githubRepoPath } from './services/githubClient.js';
import { HttpError, log } from './services/http.js';
import { publishIssue } from './services/integrationService.js';
import { assertLease, claimJob, enqueue, finishJob, keepLease } from './services/jobQueue.js';
import { generatePulseSummary } from './services/ollamaService.js';
import { addPlaybookCommits, buildContextFromPlaybook, getProjectPlaybook, saveCommitAnalysis } from './services/playbookService.js';
import { deliverDigest, queueRisk, runRisk, storePull } from './services/prService.js';
import { indexCodebase } from './services/ragService.js';
import { workerRepository } from './services/repositoryAccess.js';
import { commitSha, withRepository } from './services/repositoryIdentity.js';
import { listRecords, readRecord, readSnapshot, saveRecord, saveSnapshot } from './services/repositoryStore.js';
import { broadcast } from './services/sseService.js';

const minute = 60000;
const day = 1440 * minute;

async function sync(repository, job, signal) {
  const previous = await readSnapshot();
  const repoData = await fetchRepoData(repository, previous, signal);
  const version = createHash('sha256').update(JSON.stringify([
    repoData.commits.slice(0, 12).map(item => item.sha),
    repoData.pullRequests.slice(0, 20).map(item => [item.number, item.updatedAt]),
    repoData.issues.slice(0, 20).map(item => [item.number, item.updatedAt]),
  ])).digest('hex');
  const settings = await readRecord('settings', 'workspace');
  const headSha = repoData.commits[0]?.sha;
  const db = await getDb();
  await assertLease(job);
  await db.transaction(async tx => {
    await saveSnapshot({ repoData, headSha }, version, tx);
    for (const pull of repoData.pullRequests) await storePull(pull, tx);
    await addPlaybookCommits(repository.owner, repository.name, repoData.commits.map(commit => ({
      commitId: commit.sha, shortId: commit.sha.slice(0, 7), timestamp: commit.date,
      author: commit.author, branch: commit.branch, message: commit.message, eventType: 'commit',
    })), tx);
    if ((repository.installationId || job.payload.withSummary) && (repoData.commits.length || repoData.pullRequests.length)) {
      await enqueue(repository.key, 'summary', version, { version }, { db: tx });
    }
    if (repository.installationId && settings?.indexCode && headSha) await enqueue(repository.key, 'index', headSha, { revision: headSha }, { db: tx });
    if (repository.installationId) {
      // Use recent base/head pairs as the idempotency key. The webhook path queues changed PRs independently.
      for (const pull of repoData.pullRequests.slice(0, 8)) await queueRisk(repository, pull, undefined, tx);
    }
    await broadcast(null, null, 'repository_synced', {}, tx);
  });

  if (repository.installationId && (!previous || Date.now() - Number((await readRecord('sync', 'closed-pulls'))?.at || 0) >= 6 * 60 * minute)) {
    const endpoint = githubRepoPath(repository.owner, repository.name) + '/pulls?state=closed&sort=updated&direction=desc';
    const closed = await fetchPages(endpoint, repository.token, { maxPages: 2, signal });
    await assertLease(job);
    for (const pull of closed.items) await storePull(normalizePull(pull));
    await saveRecord('sync', 'closed-pulls', { at: Date.now(), partial: closed.partial });
    await broadcast(null, null, 'team_updated', {});
  }
}

async function processWebhook(repository, job, signal) {
  const { event, action, pull, review } = job.payload;
  const db = await getDb();
  await assertLease(job);
  if (signal.aborted) throw signal.reason;
  if (event === 'pull_request') {
    await storePull(pull);
    const column = job.payload.merged ? 'done' : action === 'opened' && pull.isDraft ? 'in_progress' : 'in_review';
    if (['opened', 'reopened', 'synchronize', 'ready_for_review'].includes(action) || job.payload.merged) {
      await advanceLinkedTasks(pull.number, column, pull.updatedAt);
      if (repository.installationId) await queueRisk(repository, pull);
    }
  }
  if (event === 'pull_request_review' && action === 'submitted' &&
      Number.isSafeInteger(job.payload.number) && Number.isFinite(Date.parse(review?.time)) &&
      review.login && review.login !== job.payload.author && review.type !== 'Bot' && review.state !== 'pending') {
    const id = String(job.payload.number);
    const last = await readRecord('review', id);
    if (!last || Date.parse(last.firstReviewAt) > Date.parse(review.time)) {
      await saveRecord('review', id, { number: job.payload.number, firstReviewAt: review.time });
    }
  }
  if (event === 'deployment_status' && job.payload.id && Number.isFinite(Date.parse(job.payload.time)) &&
      job.payload.state === 'success' && (job.payload.production || /^prod(?:uction)?$/i.test(job.payload.environment || ''))) {
    const id = String(job.payload.id);
    const time = Date.parse(job.payload.time);
    const existing = await readRecord('deployment', id);
    if (!existing || Date.parse(existing.time) > time) {
      if (existing) await db.run('DELETE FROM repository_records WHERE repository_id=? AND kind=? AND record_id=?', repository.key, 'deployment', id);
      await saveRecord('deployment', id, { time: job.payload.time, state: 'success' }, undefined, time);
    }
  }
  if (event === 'push' && !job.payload.deleted && /^refs\/heads\//.test(job.payload.ref)) {
    if (repository.installationId) {
      const changed = job.payload.ref.slice('refs/heads/'.length);
      const affected = (await listRecords('pull', 120)).filter(pr => pr.state === 'open' && pr.baseBranch === changed);
      for (const pr of affected.slice(0, 20)) await queueRisk(repository, pr, 'base-push:' + job.payload.after);
    }
    if (/^[0-9a-f]{40}$/i.test(job.payload.after || '')) {
      await broadcast(null, null, 'new_event', {
        type: 'commit', eventType: 'commit', commitId: job.payload.after, branch: job.payload.ref.slice('refs/heads/'.length),
        author: job.payload.author || 'GitHub', message: job.payload.message || 'Repository updated',
        timestamp: job.payload.timestamp || new Date().toISOString(),
      });
    }
  }
  if (['push', 'pull_request', 'repository'].includes(event)) {
    // Batch bursts into one refresh, after GitHub's read endpoints have caught up.
    await enqueue(repository.key, 'sync', 'event:' + Math.floor(Date.now() / minute), {}, { availableAt: Date.now() + 4000 });
  }
  await broadcast(null, null, 'team_updated', {});
}

async function runJob(repository, job, signal) {
  switch (job.kind) {
    case 'sync':
      return sync(repository, job, signal);
    case 'webhook':
      return processWebhook(repository, job, signal);
    case 'summary': {
      const snapshot = await readSnapshot();
      if (!snapshot || snapshot.version !== job.payload.version) return;
      const context = await buildContextFromPlaybook(repository.owner, repository.name);
      const summary = await generatePulseSummary(snapshot.repoData, context, signal);
      if (!summary) throw new HttpError(503, 'MODEL_UNAVAILABLE', 'The model could not generate a repository summary.');
      await assertLease(job);
      await saveRecord('summary', 'current', { version: snapshot.version, summary });
      await broadcast(null, null, 'summary', { summary, playbookAvailable: Boolean(context) });
      return;
    }
    case 'analysis': {
      const sha = commitSha(job.payload.sha);
      if (await readRecord('analysis', sha)) return;
      const result = await analyzeCommit(repository.owner, repository.name, sha, repository.token, signal);
      const full = commitSha(result.commitMeta.sha, { full: true });
      await assertLease(job);
      await saveCommitAnalysis(repository, full, result, { filesChanged: result.commitMeta.filesChanged });
      await saveRecord('analysis', full, result);
      if (sha !== full) await saveRecord('analysis', sha, result);
      await broadcast(null, null, 'commit_analyzed', { sha: full });
      return;
    }
    case 'repository-analysis': {
      const project = await getProjectPlaybook(repository.owner, repository.name);
      const pending = (project?.commits || []).filter(item => !item.analyzedAt).slice(-10);
      for (const entry of pending) await enqueue(repository.key, 'analysis', commitSha(entry.commitId), { sha: entry.commitId });
      return;
    }
    case 'pr-risk':
      return runRisk(repository, job.payload.number, signal, job);
    case 'deadline':
      return reconcileDeadlines();
    case 'digest':
      return deliverDigest(repository, job, signal);
    case 'issue':
      return publishIssue(repository, job, signal);
    case 'index': {
      const snapshot = await readSnapshot();
      if (snapshot?.headSha !== job.payload.revision) return;
      await indexCodebase(repository, job.payload.revision, signal);
      await broadcast(null, null, 'team_updated', {});
      return;
    }
    default:
      throw new HttpError(400, 'UNKNOWN_JOB', 'This worker does not recognize the job.');
  }
}

export async function processOneJob(shutdown) {
  const job = await claimJob();
  if (!job) return false;
  const controller = new AbortController();
  const timeout = AbortSignal.timeout(job.kind === 'index' ? 360000 : 180000);
  const signals = [controller.signal, timeout];
  if (shutdown) signals.push(shutdown);
  const signal = AbortSignal.any(signals);
  const renewal = setInterval(() => {
    keepLease(job).then(owned => { if (!owned) controller.abort(); }, () => controller.abort());
  }, 25000);
  renewal.unref();
  const started = Date.now();
  let failure;
  try {
    const repository = await workerRepository(job.repositoryId);
    await withRepository(repository, () => runJob(repository, job, signal));
    if (signal.aborted) throw signal.reason;
  } catch (error) {
    failure = error;
  } finally {
    clearInterval(renewal);
  }

  const status = await finishJob(job, failure);
  log(status === 'failed' ? 'error' : 'info', 'job_finished', {
    jobId: job.id, kind: job.kind, status, attempt: job.attempts, durationMs: Date.now() - started,
    ...(failure ? { code: failure.code || 'JOB_FAILED' } : {}),
  });
  if (job.kind !== 'webhook') {
    await withRepository({ key: job.repositoryId }, () => broadcast(null, null, 'job_status', { kind: job.kind, status }));
  }
  return true;
}

async function maintain(workerId, cursor) {
  const db = await getDb();
  const now = Date.now();
  await db.run('INSERT INTO worker_heartbeats (id, updated_at) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET updated_at=excluded.updated_at', workerId, now);
  const rows = await db.all('SELECT id FROM repositories WHERE active = 1 AND id > ? ORDER BY id LIMIT 100', cursor);
  const date = new Date(now).toISOString().slice(0, 10);
  for (const row of rows) {
    await withRepository({ key: row.id }, async () => {
      // Public guest repositories only sync while someone is using them.
      if (!row.id.startsWith('public:')) await enqueue(row.id, 'sync', 'periodic:' + Math.floor(now / (30 * minute)));
      const hasTasks = await db.get('SELECT id FROM tasks WHERE repository_id = ? LIMIT 1', row.id);
      if (hasTasks) await enqueue(row.id, 'deadline', date);
      const settings = await readRecord('settings', 'workspace');
      if (settings?.digestEnabled && new Date(now).getUTCHours() >= settings.digestHourUtc) {
        await enqueue(row.id, 'digest', date, { date });
      }
    });
  }
  if (rows.length < 100) {
    await db.run('DELETE FROM sessions WHERE expires_at < ?', now);
    await db.run('DELETE FROM rate_buckets WHERE expires_at < ?', now);
    await db.run('DELETE FROM worker_heartbeats WHERE updated_at < ?', now - day);
    await db.run('DELETE FROM repository_events WHERE created_at < ?', now - 2 * day);
    await db.run('DELETE FROM jobs WHERE status IN (?, ?) AND updated_at < ?', 'completed', 'failed', now - 30 * day);
    await db.run('DELETE FROM webhook_deliveries WHERE received_at < ?', now - 30 * day);
  }
  return rows.length === 100 ? rows.at(-1).id : '';
}

export function startWorker({ concurrency = 2 } = {}) {
  const stopping = new AbortController();
  const { signal } = stopping;
  const id = randomUUID();
  const consume = async () => {
    while (!signal.aborted) {
      let worked;
      try {
        worked = await processOneJob(signal);
      } catch (error) {
        log('error', 'worker_iteration_failed', { code: error.code || 'WORKER_ERROR' });
      }
      if (!worked) await pause(1000, undefined, { signal }).catch(() => {});
    }
  };
  const heartbeat = async () => {
    let cursor = '';
    let nextSchedule = 0;
    while (!signal.aborted) {
      try {
        const db = await getDb();
        const now = Date.now();
        if (now >= nextSchedule) {
          cursor = await maintain(id, cursor);
          nextSchedule = now + (cursor ? 15000 : minute);
        } else {
          await db.run('UPDATE worker_heartbeats SET updated_at=? WHERE id=?', now, id);
        }
      } catch (error) {
        log('error', 'worker_maintenance_failed', { code: error.code || 'WORKER_ERROR' });
      }
      await pause(15000, undefined, { signal }).catch(() => {});
    }
  };
  const running = Promise.all([heartbeat(), ...Array.from({ length: concurrency }, consume)]);
  return async () => {
    stopping.abort();
    await running;
    const db = await getDb();
    await db.run('DELETE FROM worker_heartbeats WHERE id = ?', id);
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await getDb();
  const stop = startWorker();
  log('info', 'worker_started');
  const shutdown = async () => {
    await stop();
    await closeDb();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
