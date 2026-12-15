
import express from 'express';
import { asyncRoute } from '../services/http.js';
import { budget } from '../services/limits.js';
import { enqueue, repositoryJobs } from '../services/jobQueue.js';
import { getProjectPlaybook, getAllContributorPlaybooks } from '../services/playbookService.js';
import { repoAccess } from '../services/repositoryAccess.js';
import { commitSha } from '../services/repositoryIdentity.js';

const router = express.Router();
const root = '/playbook/:owner/:repo';

router.get(root, repoAccess(), asyncRoute(async (req, res) => {
  const { owner, name } = req.repository;
  const [project, contributors] = await Promise.all([getProjectPlaybook(owner, name), getAllContributorPlaybooks(owner, name)]);
  res.json({ project, contributors });
}));

router.get(root + '/commit/:sha', repoAccess(), asyncRoute(async (req, res) => {
  const { owner, name } = req.repository;
  const sha = commitSha(req.params.sha);
  const project = await getProjectPlaybook(owner, name);
  const found = project?.commits.filter(commit => commit.commitId?.startsWith(sha) && commit.analyzedAt) || [];
  const commit = found.length === 1 ? { ...found[0], sha: found[0].commitId } : null;
  res.json({ found: Boolean(commit), commit });
}));

router.get(root + '/commits/status', repoAccess(), asyncRoute(async (req, res) => {
  const { key, owner, name } = req.repository;
  const [project, jobs] = await Promise.all([getProjectPlaybook(owner, name), repositoryJobs(key)]);
  const commits = (project?.commits || []).map(commit => ({ sha: commit.commitId, shortId: commit.shortId, analyzed: Boolean(commit.analyzedAt) }));
  const analyzedCommits = commits.filter(commit => commit.analyzed).map(commit => ({ ...commit, hasAnalysis: true }));
  res.json({
    total: commits.length, pending: commits.length - analyzedCommits.length, analyzed: analyzedCommits.length,
    commits, analyzedCommits, isProcessing: jobs.some(job => ['analysis', 'repository-analysis'].includes(job.kind) && ['queued', 'retry', 'running'].includes(job.status)),
  });
}));

router.post(root + '/analyze', budget('analyze-playbook', 3), repoAccess('member'), asyncRoute(async (req, res) => {
  const id = await enqueue(req.repository.key, 'repository-analysis', String(Math.floor(Date.now() / 600000)));
  res.status(202).json({ jobId: id, status: 'queued' });
}));

export default router;
