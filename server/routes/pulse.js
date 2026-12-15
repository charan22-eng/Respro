
import express from 'express';
import { asyncRoute, HttpError, log } from '../services/http.js';
import { budget } from '../services/limits.js';
import { enqueue, jobId, latestJob, readJob } from '../services/jobQueue.js';
import { getProjectPlaybook } from '../services/playbookService.js';
import { publicRepository, repoAccess } from '../services/repositoryAccess.js';
import { commitSha } from '../services/repositoryIdentity.js';
import { readRecord, readSnapshot } from '../services/repositoryStore.js';
import { eventCursor, streamRepositoryEvents } from '../services/sseService.js';
import { config } from '../config.js';
import { localModels } from '../services/chatModels.js';
import { streamChatResponse } from '../services/chatService.js';

const router = express.Router();
const running = new Set(['queued', 'running', 'retry']);

function emptySnapshot(repo) {
  return {
    meta: {
      owner: repo.owner, name: repo.name, fullName: repo.owner + '/' + repo.name,
      defaultBranch: repo.defaultBranch, htmlUrl: repo.url, private: repo.private,
    },
    commits: [], contributors: [], branches: [], issues: [], pullRequests: [], blockers: [],
  };
}

async function getPulse(repository, queueSync, forceRefresh) {
  const cursor = await eventCursor();
  const snapshot = await readSnapshot();
  let lastSync = await latestJob(repository.key, 'sync');
  const active = running.has(lastSync?.status);
  const refresh = forceRefresh || !snapshot || Date.now() - snapshot.updatedAt > 30 * 60000;
  if (queueSync && refresh && !active) {
    const interval = forceRefresh ? 60000 : 5 * 60000;
    await enqueue(repository.key, 'sync', 'request:' + Math.floor(Date.now() / interval), { withSummary: true }, { retryFailed: forceRefresh });
    lastSync = await latestJob(repository.key, 'sync');
  }
  const summary = await readRecord('summary', 'current');
  const currentSummary = snapshot && summary?.version === snapshot.version ? summary.summary : null;
  let lastSummary = await latestJob(repository.key, 'summary');
  if (queueSync && forceRefresh && snapshot && !currentSummary && lastSummary?.status === 'failed') {
    await enqueue(repository.key, 'summary', snapshot.version, { version: snapshot.version }, { retryFailed: true });
    lastSummary = await latestJob(repository.key, 'summary');
  }
  const summaryPending = !currentSummary && (running.has(lastSummary?.status) || running.has(lastSync?.status));
  const summaryError = lastSummary?.errorCode === 'OLLAMA_MODEL_NOT_FOUND'
    ? 'Ollama could not find the configured summary model.'
    : 'The AI summary is temporarily unavailable.';
  return {
    repoData: snapshot?.repoData || emptySnapshot(repository),
    repository: publicRepository(repository),
    eventCursor: cursor,
    snapshotAvailable: Boolean(snapshot),
    syncStatus: lastSync?.status || (snapshot ? 'completed' : 'queued'),
    syncError: lastSync?.errorCode || null,
    syncRetryAt: lastSync?.status === 'retry' ? new Date(lastSync.availableAt).toISOString() : null,
    summary: currentSummary,
    summaryError: !currentSummary && lastSummary?.status === 'failed' ? summaryError : null,
    aiPending: summaryPending,
    playbookAvailable: Boolean(snapshot?.repoData?.commits.length),
    cached: Boolean(snapshot),
  };
}

router.post('/pulse', budget('sync', 12), repoAccess('viewer', req => req.body?.repoUrl), asyncRoute(async (req, res) => {
  const data = await getPulse(req.repository, true, req.body.forceRefresh === true);
  res.status(data.snapshotAvailable ? 200 : 202).json(data);
}));

router.get('/snapshot/:owner/:repo', repoAccess(), asyncRoute(async (req, res) => {
  res.json(await getPulse(req.repository, false, false));
}));

router.get('/events/:owner/:repo', budget('events', 12), repoAccess(), asyncRoute(streamRepositoryEvents));

const canRunLocal = req => !config.production || Boolean(req.session?.user);
router.get('/chat/models', budget('chat-models', 20), asyncRoute(async (req, res) => {
  res.json(canRunLocal(req) ? await localModels() : { models: [], signInRequired: true });
}));

const chat = scope => asyncRoute(async (req, res) => {
  if (scope === 'snapshot' && (req.repository.private || req.repository.role !== 'viewer')) {
    throw new HttpError(403, 'SNAPSHOT_ONLY', 'Refresh the workspace to use your current repository access.');
  }
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  const send = frame => {
    if (res.destroyed) return;
    if (!res.headersSent) {
      res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'private, no-cache, no-transform', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
    }
    if (!res.write('data: ' + JSON.stringify(frame) + '\n\n')) {
      controller.abort();
      res.end();
    }
  };
  try {
    const result = await streamChatResponse(req.body?.messages, req.repository, chunk => send({ chunk }),
      controller.signal, req.body?.modelOptions, scope, canRunLocal(req));
    send({ done: true, fullResponse: result.answer, sources: result.sources });
    if (!res.destroyed) res.end();
  } catch (error) {
    if (res.destroyed) return;
    if (!res.headersSent) throw error;
    log('error', 'chat_stream_failed', { requestId: req.id, code: error.code || 'CHAT_FAILED' });
    send({ error: error instanceof HttpError ? error.message : 'The chat service could not finish this response.' });
    res.end();
  }
});

router.post('/chat/help', budget('chat-help', 12), chat('help'));
router.post('/chat/snapshot', budget('chat', 4), repoAccess('viewer', req => req.body?.repoUrl), chat('snapshot'));
router.post('/chat', budget('chat', 4), repoAccess('member', req => req.body?.repoUrl), chat('repository'));

router.post('/commit/analyze', budget('analyze', 8), repoAccess('member', req => req.body?.owner + '/' + req.body?.repo), asyncRoute(async (req, res) => {
  const sha = commitSha(req.body.sha);
  const cached = await readRecord('analysis', sha);
  if (cached) return res.json({ ...cached, cached: true });
  const id = await enqueue(req.repository.key, 'analysis', sha, { sha }, { retryFailed: true });
  res.status(202).json({ jobId: id, status: 'queued' });
}));

router.get('/commit/:owner/:repo/:sha/analysis', repoAccess('member'), asyncRoute(async (req, res) => {
  const sha = commitSha(req.params.sha);
  const result = await readRecord('analysis', sha);
  const expected = jobId(req.repository.key, 'analysis', sha);
  const job = req.query.job === expected ? await readJob(req.repository.key, expected) : null;
  if (result) return res.json(result);
  if (!job || job.kind !== 'analysis') throw new HttpError(404, 'ANALYSIS_NOT_FOUND', 'This commit analysis has not been requested.');
  if (job.status === 'failed') throw new HttpError(422, job.last_error || 'ANALYSIS_FAILED', 'Commit analysis did not finish. Try again when GitHub and the AI model are available.');
  return res.status(202).json({ status: job.status });
}));

router.get('/repos/:owner/:repo/contributors/:username/commits', repoAccess(), asyncRoute(async (req, res) => {
  const { owner, name } = req.repository;
  const project = await getProjectPlaybook(owner, name);
  const login = req.params.username.toLowerCase();
  const commits = (project?.commits || []).filter(entry => entry.author?.toLowerCase() === login).slice(-5).reverse();
  res.json(commits.map(entry => ({ sha: entry.commitId, date: entry.timestamp, message: entry.message, author: entry.author })));
}));

export default router;
