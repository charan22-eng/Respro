
import express from 'express';
import { z } from 'zod';
import { getDb } from '../services/db.js';
import { installationCredential } from '../services/githubClient.js';
import { asyncRoute, HttpError } from '../services/http.js';
import { getProject, slackDestination } from '../services/integrationService.js';
import { enqueue, repositoryJobs } from '../services/jobQueue.js';
import { budget } from '../services/limits.js';
import { formatDigest, queueRisk, teamReport, validNumber } from '../services/prService.js';
import { repoAccess } from '../services/repositoryAccess.js';
import { audit, listRecords, readRecord, readSnapshot, saveRecord } from '../services/repositoryStore.js';
import { broadcast } from '../services/sseService.js';

const router = express.Router();
const root = '/workspace/:owner/:repo';
const settingsSchema = z.object({
  publishChecks: z.boolean().optional(),
  indexCode: z.boolean().optional(),
  digestEnabled: z.boolean().optional(),
  digestHourUtc: z.number().int().min(0).max(23).optional(),
  projectId: z.string().regex(/^PVT_[A-Za-z0-9_-]{3,120}$/).nullable().optional(),
}).strict();
const issueSchema = z.object({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().max(4500).default(''),
  requestId: z.string().uuid(),
  addToProject: z.boolean().default(false),
}).strict();

function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpError(400, 'INVALID_WORKSPACE_INPUT', 'Review the workspace fields and try again.');
  return result.data;
}

function requireInstallation(repo) {
  if (!repo.installationId) throw new HttpError(409, 'INSTALLATION_REQUIRED', 'Install the GitHub App on this repository to enable integrations.');
}

router.get(root, repoAccess('member'), asyncRoute(async (req, res) => {
  const repository = req.repository;
  const [report, jobs, index, issueRequests] = await Promise.all([
    teamReport(repository), repositoryJobs(repository.key), readRecord('index', 'status'), listRecords('issue-request', 10),
  ]);
  res.json({
    ...report, jobs: jobs.slice(0, 15), role: repository.role, installed: Boolean(repository.installationId),
    integrations: { slack: Boolean(slackDestination(repository)) }, index,
    issues: issueRequests.map(({ title, state, url, projectState }) => ({ title, state, url, projectState })),
  });
}));

router.get(root + '/metrics.csv', repoAccess('member'), asyncRoute(async (req, res) => {
  const { metrics } = await teamReport(req.repository);
  const rows = [
    ['metric', 'window_days', 'median_minutes', 'p90_minutes', 'samples'],
    ['first_review', 30, metrics.firstReview.median, metrics.firstReview.p90, metrics.firstReview.samples],
    ['merge', 30, metrics.merge.median, metrics.merge.p90, metrics.merge.samples],
    ['merged_pull_requests', 30, null, null, metrics.merged],
    ['successful_production_deployments', 30, null, null, metrics.productionDeployments],
  ];
  res.attachment('respro-delivery-metrics.csv').type('text/csv').send(rows.map(row => row.join(',')).join('\n') + '\n');
}));

router.get(root + '/digest-preview', repoAccess('member'), asyncRoute(async (req, res) => {
  res.json({ digest: formatDigest(await teamReport(req.repository)) });
}));

router.get(root + '/audit', repoAccess('admin'), asyncRoute(async (_req, res) => {
  res.json({ events: await listRecords('audit', 100) });
}));

router.patch(root + '/settings', budget('settings', 16), repoAccess('admin'), asyncRoute(async (req, res) => {
  const repository = req.repository;
  requireInstallation(repository);
  const input = validate(settingsSchema, req.body);
  if (input.digestEnabled && !slackDestination(repository)) {
    throw new HttpError(409, 'SLACK_UNCONFIGURED', 'Configure a Slack destination for this repository before enabling the digest.');
  }
  let project;
  if (input.projectId) project = await getProject(input.projectId, { ...repository, token: await installationCredential(repository.installationId, repository.id) });
  else if (input.projectId === null) project = null;
  const db = await getDb();
  const settings = await db.transaction(async tx => {
    const live = await tx.run('UPDATE repositories SET active=active WHERE id=? AND active=1', repository.key);
    if (!live.changes) throw new HttpError(404, 'REPOSITORY_DISCONNECTED', 'The repository connection was removed.');
    const prior = await readRecord('settings', 'workspace', tx);
    const next = {
      publishChecks: false, indexCode: false, digestEnabled: false, digestHourUtc: 14,
      ...prior, ...input, ...(project !== undefined ? { project } : {}),
    };
    if (input.indexCode === false) {
      await tx.run('DELETE FROM file_embeddings WHERE repo_id=?', repository.key);
      await tx.run("DELETE FROM repository_records WHERE repository_id=? AND kind='index'", repository.key);
    }
    if (input.indexCode === true) {
      const snapshot = await readSnapshot(tx);
      if (snapshot?.headSha) await enqueue(repository.key, 'index', snapshot.headSha + ':enabled:' + Math.floor(Date.now() / 60000), { revision: snapshot.headSha }, { db: tx });
    }
    await saveRecord('settings', 'workspace', next, tx);
    await audit('settings.updated', repository.actor, { fields: Object.keys(input) }, tx);
    await broadcast(null, null, 'team_updated', {}, tx);
    return next;
  });
  if (settings.publishChecks && input.publishChecks) {
    const report = await teamReport(repository);
    for (const pull of report.open.slice(0, 8)) await queueRisk(repository, pull, 'publish:' + Math.floor(Date.now() / 60000));
  }
  res.json({ settings });
}));

router.post(root + '/pulls/:number/forecast', budget('forecast', 12), repoAccess('editor'), asyncRoute(async (req, res) => {
  const repository = req.repository;
  requireInstallation(repository);
  const number = validNumber(req.params.number);
  const report = await teamReport(repository);
  const pull = report.open.find(item => item.number === number);
  if (!pull || pull.isDraft) throw new HttpError(404, 'PULL_REQUEST_UNAVAILABLE', 'Choose an open pull request that is ready for review.');
  const jobId = await queueRisk(repository, pull, 'manual:' + Math.floor(Date.now() / 60000));
  res.status(202).json({ jobId, status: 'queued' });
}));

router.post(root + '/issues', budget('create-issue', 8), repoAccess('editor'), asyncRoute(async (req, res) => {
  const repository = req.repository;
  requireInstallation(repository);
  const input = validate(issueSchema, req.body);
  const db = await getDb();
  const jobId = await db.transaction(async tx => {
    const settings = await readRecord('settings', 'workspace', tx);
    if (input.addToProject && !settings?.projectId) throw new HttpError(409, 'PROJECT_REQUIRED', 'Connect a GitHub Project first.');
    const request = { title: input.title, body: input.body, state: 'queued', actor: repository.actor, projectId: input.addToProject ? settings.projectId : null };
    const result = await tx.run(
      'INSERT INTO repository_records (repository_id, kind, record_id, data, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      repository.key, 'issue-request', input.requestId, JSON.stringify(request), Date.now(),
    );
    if (result.changes) await audit('issue.queued', repository.actor, { requestId: input.requestId }, tx);
    return enqueue(repository.key, 'issue', input.requestId, { requestId: input.requestId }, { db: tx });
  });
  res.status(202).json({ jobId, status: 'queued' });
}));

export default router;
