
import { config } from '../config.js';
import { githubData, githubRepoPath } from './githubClient.js';
import { HttpError } from './http.js';
import { assertLease } from './jobQueue.js';
import { audit, readRecord, saveRecord } from './repositoryStore.js';
import { broadcast } from './sseService.js';

export function slackDestination(repository) {
  const url = config.slackDestinations[repository.key];
  return /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+$/.test(url || '') ? url : null;
}

async function graphql(query, variables, token, signal) {
  const result = await githubData('/graphql', { method: 'POST', body: { query, variables }, token, signal });
  if (result.errors?.length) throw new HttpError(422, 'GITHUB_PROJECT_ACCESS', 'GitHub Projects could not apply this change. Check the App permissions and project access.');
  return result.data;
}

export async function getProject(id, repository, signal) {
  const result = await graphql(
    'query($id: ID!) { node(id: $id) { ... on ProjectV2 { id title url owner { ... on Organization { login } ... on User { login } } } } }',
    { id }, repository.token, signal,
  );
  const project = result?.node;
  if (project?.owner?.login.toLowerCase() !== repository.owner.toLowerCase() || !/^https:\/\/github\.com\/(?:orgs|users)\//.test(project.url || '')) {
    throw new HttpError(422, 'GITHUB_PROJECT_ACCESS', 'Choose a GitHub Project owned by this repository’s account.');
  }
  return { id: project.id, title: project.title, url: project.url };
}

async function writeIssue(id, request, updates) {
  await saveRecord('issue-request', id, { ...request, ...updates });
  await broadcast(null, null, 'team_updated', {});
}

export async function publishIssue(repository, job, signal) {
  const { requestId } = job.payload;
  const request = await readRecord('issue-request', requestId);
  if (!request) return;
  if (request.state === 'sending') {
    await writeIssue(requestId, request, { state: 'unknown' });
    throw new HttpError(409, 'GITHUB_ISSUE_UNKNOWN', 'GitHub did not confirm the previous attempt. Check the repository Issues tab.');
  }
  if (!['queued', 'retry'].includes(request.state)) return;
  await assertLease(job);
  await writeIssue(requestId, request, { state: 'sending' });
  let issue;
  try {
    issue = await githubData(githubRepoPath(repository.owner, repository.name) + '/issues', {
      method: 'POST', token: repository.token, signal,
      body: { title: request.title, body: request.body + '\n\n<!-- respro-request:' + requestId + ' -->' },
    });
  } catch (error) {
    const state = error.status === 429 ? 'retry' : error.status && error.status < 500 ? 'failed' : 'unknown';
    await writeIssue(requestId, request, { state });
    if (state === 'unknown') throw new HttpError(409, 'GITHUB_ISSUE_UNKNOWN', 'GitHub did not confirm issue creation. Check Issues before retrying.');
    throw error;
  }

  const result = { state: 'created', url: repository.url + '/issues/' + issue.number, number: issue.number };
  await writeIssue(requestId, request, result);
  await audit('issue.created', request.actor, { number: issue.number });
  if (!request.projectId) return;
  try {
    await getProject(request.projectId, repository, signal);
    await assertLease(job);
    await graphql(
      'mutation($project: ID!, $content: ID!) { addProjectV2ItemById(input: { projectId: $project, contentId: $content }) { item { id } } }',
      { project: request.projectId, content: issue.node_id }, repository.token, signal,
    );
    await writeIssue(requestId, request, { ...result, projectState: 'added' });
  } catch {
    await writeIssue(requestId, request, { ...result, projectState: 'unconfirmed' });
  }
}
