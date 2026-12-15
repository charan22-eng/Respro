
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.RESPRO_DB_PATH = ':memory:';
if (process.env.RESPRO_TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.RESPRO_TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;
const secret = 'respro-test-only-webhook-secret-32';
process.env.GITHUB_WEBHOOK_SECRET = secret;
process.env.GITHUB_APP_ID = '12345';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.GITHUB_APP_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' });
process.env.GITHUB_APP_SLUG = 'respro-fixture';
process.env.GITHUB_CLIENT_ID = 'fixture-client';
process.env.GITHUB_CLIENT_SECRET = 'fixture-oauth-secret';
process.env.METRICS_TOKEN = 'fixture-metrics';
process.env.SLACK_WEBHOOKS_JSON = JSON.stringify({ '700:101': 'https://hooks.slack.com/services/fixture/fixture/fixture' });

const nativeFetch = globalThis.fetch;
const gitHubCalls = [];
const publicOAuth = 'Basic ' + Buffer.from('fixture-client:fixture-oauth-secret').toString('base64');
const fullSha = 'a'.repeat(40);
const headSha = 'b'.repeat(40);
const fixtureUser = { id: 10, login: 'octodev', name: 'Octo Dev', avatar_url: 'https://avatars.githubusercontent.com/u/10' };
const repositories = {
  atlas: { id: 101, full_name: 'acme/atlas', private: false, default_branch: 'main', owner: { login: 'acme' }, permissions: { admin: true }, description: 'Atlas' },
  vault: { id: 102, full_name: 'acme/vault', private: true, default_branch: 'main', owner: { login: 'acme' }, permissions: { pull: true }, description: 'Vault' },
};
const pull = {
  number: 27, title: 'Tidy review workflow', state: 'open', draft: false, user: { login: 'octodev' },
  head: { sha: headSha, ref: 'tidy' }, base: { sha: fullSha, ref: 'main' },
  created_at: new Date(Date.now() - 50 * 3600000).toISOString(), updated_at: new Date().toISOString(),
};
const summary = { overallHealth: 'Healthy', headline: 'Atlas review', summary: 'Default-branch activity observed.', highlights: [], concerns: [], blockers: [], recommendation: 'Review open work.' };
const oauthGrants = new Map();
let hiddenVault = false;
let issueWrites = 0;
let slackWrites = 0;
let checkWrites = 0;
let checkUpdates = 0;
let summaryModelMissing = false;
let knownCheck;

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  if (url.hostname === '127.0.0.1') return nativeFetch(input, options);
  const method = options.method || 'GET';
  const headers = new Headers(options.headers);
  if (url.hostname === 'github.com' && url.pathname === '/login/oauth/access_token') {
    const { code, code_verifier: verifier } = JSON.parse(options.body);
    assert.ok(verifier.length >= 43);
    oauthGrants.set(code, verifier);
    return Response.json({ access_token: 'fixture-user-token', expires_in: 3600 });
  }
  if (url.hostname === 'hooks.slack.com') {
    assert.equal(method, 'POST');
    slackWrites++;
    return new Response('ok');
  }
  if (url.hostname === 'localhost' && url.port === '11434' && url.pathname === '/api/chat') {
    const body = JSON.parse(options.body);
    if (body.stream) {
      const lines = [
        JSON.stringify({ message: { content: 'Atlas uses a GitHub workflow [1].' } }),
        JSON.stringify({ done: true }),
      ];
      return new Response(lines.join('\n'));
    }
    if (body.messages[0].content.includes('commit analysis')) {
      return Response.json({ message: { content: JSON.stringify({ headline: 'Update workflow', type: 'config', changeImpact: 'low', fileChanges: [], keyInsight: 'Workflow changed.' }) } });
    }
    assert.equal(body.format?.type, 'object');
    if (summaryModelMissing) return Response.json({ error: 'Configured model was not found' }, { status: 404 });
    return Response.json({ message: { content: JSON.stringify(summary) } });
  }
  assert.equal(url.origin, 'https://api.github.com', 'Unexpected network destination');
  const auth = headers.get('authorization');
  gitHubCalls.push([method, url.pathname, auth]);
  if (url.pathname === '/user') {
    assert.equal(auth, 'Bearer fixture-user-token');
    return Response.json(fixtureUser);
  }
  if (url.pathname === '/user/repos') return Response.json([repositories.atlas], { headers: { link: '<https://api.github.com/user/repos?page=2>; rel="next"' } });
  if (url.pathname === '/app/installations/700/access_tokens') {
    assert.equal(method, 'POST');
    const { repository_ids: ids } = JSON.parse(options.body);
    assert.equal(ids.length, 1);
    return Response.json({ token: 'fixture-install-' + ids[0], expires_at: new Date(Date.now() + 3600000).toISOString() });
  }
  if (url.pathname === '/graphql') {
    const { query } = JSON.parse(options.body);
    return query.startsWith('mutation')
      ? Response.json({ data: { addProjectV2ItemById: { item: { id: 'PVTI_atlas' } } } })
      : Response.json({ data: { node: { id: 'PVT_atlas', owner: { login: 'acme' }, title: 'Atlas team', url: 'https://github.com/orgs/acme/projects/8' } } });
  }
  const match = /^\/repos\/acme\/([^/]+)(.*)$/.exec(url.pathname);
  if (!match) return Response.json({}, { status: 404 });
  const [, repo, suffix] = match;
  if (repo === 'atlas' && !auth) {
    return Response.json({}, { status: 403, headers: { 'X-RateLimit-Remaining': '0', 'Retry-After': '120' } });
  }
  const metadata = repositories[repo];
  if (!metadata || (repo === 'vault' && (!auth || hiddenVault))) return Response.json({}, { status: 404 });
  if (suffix === '') return Response.json(auth ? metadata : { ...metadata, permissions: { pull: true } });
  if (suffix === '/installation') return Response.json({ id: 700 });
  if (suffix === '/pulls' && url.searchParams.get('state') === 'open') return Response.json([pull]);
  if (suffix === '/pulls') return Response.json([]);
  if (suffix === '/pulls/27') return Response.json(pull);
  if (suffix === '/pulls/27/files') return Response.json([{ filename: 'workflow.yml' }]);
  if (suffix.endsWith('/check-runs')) {
    if (method === 'POST') {
      const check = JSON.parse(options.body);
      assert.equal(check.conclusion, 'neutral');
      assert.equal(check.head_sha, headSha);
      checkWrites++;
      knownCheck = { name: check.name, external_id: check.external_id, id: 301 };
      return Response.json(knownCheck);
    }
    return Response.json({ check_runs: knownCheck ? [knownCheck] : [] });
  }
  if (suffix === '/check-runs/301' && method === 'PATCH') {
    checkUpdates++;
    return Response.json(knownCheck);
  }
  if (suffix === '/issues' && method === 'POST') {
    assert.equal(auth, 'Bearer fixture-install-101');
    assert.match(JSON.parse(options.body).body, /respro-request:/);
    issueWrites++;
    return Response.json({ number: 42, node_id: 'I_fixture' }, { status: 201 });
  }
  if (suffix === '/commits') {
    return Response.json([{ sha: fullSha, author: fixtureUser, commit: { message: 'Repository baseline', author: { date: pull.updated_at } } }]);
  }
  if (suffix.startsWith('/commits/')) {
    return Response.json({ sha: fullSha, author: fixtureUser, commit: { message: 'Repository baseline', author: { date: pull.updated_at } }, files: [{ filename: 'workflow.yml', patch: '+name: fixture', status: 'modified' }] });
  }
  return Response.json([]);
};

const { createApp } = await import('../index.js');
const { closeDb, getDb } = await import('../services/db.js');
const { createTask, changeTask, loadBoard, advanceLinkedTasks, deadlineStatus } = await import('../services/boardService.js');
const { registerRepository } = await import('../services/repositoryAccess.js');
const { withRepository } = await import('../services/repositoryIdentity.js');
const { claimJob, enqueue, finishJob, readJob } = await import('../services/jobQueue.js');
const { HttpError } = await import('../services/http.js');
const { broadcast } = await import('../services/sseService.js');
const { readRecord, saveRecord } = await import('../services/repositoryStore.js');
const { inspectMerge } = await import('../services/mergeSimulationService.js');
const { searchFiles } = await import('../services/ragService.js');
const { publishRisk } = await import('../services/prService.js');
const { processOneJob, startWorker } = await import('../worker.js');
const { importLegacy } = await import('../scripts/import-legacy.js');

let server;
let base;
let db;
let cookie;
let csrf;
const atlas = { key: '700:101', id: '101', owner: 'acme', name: 'atlas', defaultBranch: 'main', installationId: '700', private: false, url: 'https://github.com/acme/atlas', login: 'octodev', actor: '10', role: 'admin' };
const publicAtlas = { ...atlas, key: 'public:101', installationId: null };

before(async () => {
  db = await getDb();
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});

after(async () => {
  globalThis.fetch = nativeFetch;
  server?.closeAllConnections();
  if (server) await new Promise(resolve => server.close(resolve));
  await closeDb();
});

function request(route, options = {}) {
  const headers = new Headers(options.headers);
  const method = options.method || 'GET';
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (options.signedName) headers.set('Cookie', cookie);
  if (options.signedName && method !== 'GET' && options.csrf !== false) headers.set('X-CSRF-Token', csrf);
  return nativeFetch(base + route, {
    headers, method, signal: options.signal,
    body: options.body === undefined ? undefined : typeof options.body === 'string' ? options.body : JSON.stringify(options.body),
    redirect: 'manual',
  });
}

async function webhook(event, payload, { delivery = randomUUID(), raw, endpoint = '/webhook', signature } = {}) {
  const json = raw ?? JSON.stringify(payload);
  return request(endpoint, {
    method: 'POST', body: json,
    headers: {
      'X-GitHub-Event': event, 'X-GitHub-Delivery': delivery,
      'X-Hub-Signature-256': signature ?? 'sha256=' + createHmac('sha256', secret).update(json).digest('hex'),
    },
  });
}

test('OAuth requires state and PKCE, rotates the session and preserves the intended view', async () => {
  const invalid = await request('/auth/github/callback?code=missing-state');
  assert.match(invalid.headers.get('location'), /auth_error=session_expired/);
  assert.equal(oauthGrants.size, 0);
  const login = await request('/auth/github?' + new URLSearchParams({ return_to: '/?repo=acme%2Fatlas&view=team' }));
  const location = new URL(login.headers.get('location'));
  assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
  const initial = login.headers.get('set-cookie').split(';')[0];
  const query = new URLSearchParams({ code: 'safe-fixture', state: location.searchParams.get('state') });
  const result = await request('/auth/github/callback?' + query, { headers: { Cookie: initial } });
  cookie = result.headers.get('set-cookie').split(';')[0];
  assert.notEqual(cookie, initial);
  assert.match(result.headers.get('location'), /\?repo=acme%2Fatlas&view=team$/);
  const account = await request('/auth/user', { signedName: true }).then(r => r.json());
  assert.equal(account.user.login, 'octodev');
  csrf = account.csrfToken;
  assert.ok(csrf);
  const replay = await request('/auth/github/callback?' + query, { headers: { Cookie: initial } });
  assert.match(replay.headers.get('location'), /auth_error=session_expired/);
  const listed = await request('/auth/repos', { signedName: true }).then(r => r.json());
  assert.equal(listed.repositories[0].fullName, 'acme/atlas');
  assert.equal(listed.nextPage, 2);
});

test('Every private read and sensitive workspace write depends on current repository access and CSRF', async () => {
  for (const target of ['/snapshot/acme/vault', '/events/acme/vault', '/playbook/acme/vault',
    '/health/acme/vault', '/collisions/acme/vault', '/repos/acme/vault/contributors/octodev/commits']) {
    assert.equal((await request(target)).status, 404);
  }
  assert.equal((await request('/board/acme/atlas')).status, 401);
  assert.equal((await request('/workspace/acme/atlas')).status, 401);
  assert.equal((await request('/pulse', { signedName: true, csrf: false, method: 'POST', body: { repoUrl: 'acme/atlas' } })).status, 403);
  assert.equal((await request('/pulse', { signedName: true, headers: { Origin: 'https://example.test' }, method: 'POST', body: { repoUrl: 'acme/atlas' } })).status, 403);
  assert.equal((await request('/workspace/acme/vault/settings', { signedName: true, method: 'PATCH', body: { publishChecks: true } })).status, 403);
  assert.equal((await request('/snapshot/acme/vault', { signedName: true })).status, 200);
  hiddenVault = true;
  assert.equal((await request('/snapshot/acme/vault', { signedName: true })).status, 404);
  assert.equal((await request('/events/acme/vault', { signedName: true })).status, 404);
  hiddenVault = false;
  const privateView = await request('/snapshot/acme/atlas', { signedName: true }).then(r => r.json());
  const publicView = await request('/snapshot/acme/atlas').then(r => r.json());
  assert.equal(privateView.repository.key, atlas.key);
  assert.equal(publicView.repository.key, publicAtlas.key);
});

test('Signed webhook intake rejects invalid signatures, deduplicates and processes a PR event', async () => {
  const payload = { action: 'opened', repository: repositories.atlas, installation: { id: 700 }, pull_request: pull };
  assert.equal((await webhook('pull_request', payload, { signature: 'sha256=' + '0'.repeat(64) })).status, 401);
  const compact = JSON.stringify(payload);
  const signature = 'sha256=' + createHmac('sha256', secret).update(compact).digest('hex');
  assert.equal((await webhook('pull_request', payload, { raw: compact + ' ', signature })).status, 401);
  assert.equal((await webhook('pull_request', payload, { endpoint: '/webhook/acme/vault' })).status, 400);
  const delivery = randomUUID();
  assert.equal((await webhook('pull_request', payload, { delivery })).status, 202);
  assert.equal((await webhook('pull_request', payload, { delivery })).status, 200);
  assert.equal((await webhook('pull_request', payload)).status, 200);
  assert.equal((await db.get("SELECT COUNT(*) AS count FROM jobs WHERE kind='webhook'")).count.toString(), '1');
  assert.equal(await processOneJob(), true);
  const record = await withRepository(atlas, () => readRecord('pull', '27'));
  assert.equal(record.title, pull.title);
  // Isolate the signed push from the PR fixture's automatic follow-up work.
  await db.run("DELETE FROM jobs WHERE repository_id=? AND status='queued'", atlas.key);
  const push = await webhook('push', {
    ref: 'refs/heads/preview', after: headSha, repository: repositories.atlas, installation: { id: 700 },
    sender: fixtureUser, head_commit: { message: 'Update the preview workflow', timestamp: pull.updated_at },
  });
  assert.equal(push.status, 202);
  assert.ok(await processOneJob());
  const event = await db.get("SELECT data FROM repository_events WHERE repository_id=? AND event_type='new_event'", atlas.key);
  assert.equal(JSON.parse(event.data).commitId, headSha);
  assert.equal(JSON.parse(event.data).branch, 'preview');
  await db.run("DELETE FROM jobs WHERE repository_id=? AND status='queued'", atlas.key);
});

test('Task edits use compare-and-swap, PR states only advance and workspace records stay isolated', async () => {
  const deadline = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const task = await withRepository(atlas, () => createTask({ title: 'Review rollout', deadline, priority: 'high', linkedPR: 27 }, atlas));
  const edits = await withRepository(atlas, () => Promise.allSettled([
    changeTask(task.id, { description: 'One author' }, atlas, { version: 1 }),
    changeTask(task.id, { description: 'Second author' }, atlas, { version: 1 }),
  ]));
  assert.equal(edits.filter(edit => edit.status === 'fulfilled').length, 1);
  assert.equal(edits.find(edit => edit.status === 'rejected').reason.code, 'TASK_VERSION_CONFLICT');
  await withRepository(atlas, async () => {
    await advanceLinkedTasks(27, 'in_review', '2026-12-08T12:00:00Z');
    await advanceLinkedTasks(27, 'in_progress', '2026-12-08T13:00:00Z');
    assert.equal((await loadBoard()).tasks[0].column, 'in_review');
    await advanceLinkedTasks(27, 'done', '2026-12-08T14:00:00Z');
    assert.equal((await loadBoard()).tasks[0].column, 'done');
  });
  assert.equal((await withRepository(publicAtlas, loadBoard)).tasks.length, 0);
  assert.equal(deadlineStatus({ deadline: '2026-12-09', column: 'todo' }, new Date('2026-12-09T23:59:00Z')).daysRemaining, 0);
  assert.equal(deadlineStatus({ deadline: '2026-12-08', column: 'todo' }, new Date('2026-12-09T00:00:00Z')).deadlineStatus, 'overdue');
});

test('Worker claims are serialized per repository and a lost lease cannot finish someone else’s job', async () => {
  const first = await enqueue(atlas.key, 'fixture-one', '1');
  assert.equal(await enqueue(atlas.key, 'fixture-one', '1'), first);
  await enqueue(atlas.key, 'fixture-two', '2');
  const claims = (await Promise.all([claimJob(), claimJob()])).filter(Boolean);
  assert.equal(claims.length, 1);
  assert.equal(await finishJob({ ...claims[0], lease: randomUUID() }), 'expired');
  assert.equal(await finishJob(claims[0]), 'completed');
  const next = await claimJob();
  assert.equal(next.repositoryId, atlas.key);
  await finishJob(next);
});

test('Expired worker leases can be recovered with the original durable job identity', async () => {
  const id = await enqueue(atlas.key, 'fixture-recovery', '1');
  const first = await claimJob();
  assert.equal(first.id, id);
  const second = await claimJob(Date.now() + 120001);
  assert.equal(second.id, first.id);
  assert.notEqual(second.lease, first.lease);
  assert.equal(second.attempts, 2);
  assert.equal(await finishJob(first), 'expired');
  assert.equal(await finishJob(second), 'completed');
});

test('Public live event replay excludes team data and resumes from the persisted cursor', async () => {
  await withRepository(publicAtlas, async () => {
    await broadcast(null, null, 'board_updated', { taskTitle: 'Internal planning' });
    await broadcast(null, null, 'repository_synced', { refreshed: true });
  });
  const controller = new AbortController();
  const response = await request('/events/acme/atlas', { headers: { 'Last-Event-ID': '0' }, signal: controller.signal });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  let text = '';
  try {
    while (!text.includes('event: repository_synced')) {
      const frame = await reader.read();
      assert.notEqual(frame.done, true);
      text += Buffer.from(frame.value).toString('utf8');
    }
    assert.match(text, /id: \d+/);
    assert.doesNotMatch(text, /Internal planning|board_updated/);
  } finally {
    controller.abort();
    await reader.cancel().catch(() => {});
  }
});

test('Repository status exposes the scheduled retry time when GitHub rate limits a sync', async () => {
  const id = await enqueue(publicAtlas.key, 'sync', 'fixture-rate-limit');
  const job = await claimJob();
  assert.equal(job.id, id);
  try {
    await finishJob(job, new HttpError(429, 'GITHUB_RATE_LIMIT', 'GitHub is rate limiting requests.', { retryAfter: 120 }));
    const pulse = await request('/snapshot/acme/atlas').then(response => response.json());
    assert.equal(pulse.syncStatus, 'retry');
    assert.equal(pulse.syncError, 'GITHUB_RATE_LIMIT');
    const retryIn = Date.parse(pulse.syncRetryAt) - Date.now();
    assert.ok(retryIn > 110000 && retryIn <= 120000);
  } finally {
    await db.run('DELETE FROM jobs WHERE id=? AND repository_id=?', id, publicAtlas.key);
  }
});

test('Public sync uses the OAuth quota, and summary and commit analysis run from the durable queue', async () => {
  const start = gitHubCalls.length;
  const pulse = await request('/pulse', { method: 'POST', body: { repoUrl: 'acme/atlas' } });
  assert.equal(pulse.status, 202);
  assert.ok(await processOneJob());
  summaryModelMissing = true;
  try {
    assert.ok(await processOneJob());
    const unavailable = await request('/snapshot/acme/atlas').then(response => response.json());
    assert.equal(unavailable.snapshotAvailable, true);
    assert.equal(unavailable.aiPending, false);
    assert.match(unavailable.summaryError, /Ollama could not find/);
  } finally {
    summaryModelMissing = false;
  }
  const refresh = await request('/pulse', { method: 'POST', body: { repoUrl: 'acme/atlas', forceRefresh: true } });
  assert.equal(refresh.status, 200);
  assert.equal((await refresh.json()).aiPending, true);
  assert.ok(await processOneJob());
  assert.ok(await processOneJob());
  const repositoryReads = gitHubCalls.slice(start).filter(([method, path]) => method === 'GET' && path.startsWith('/repos/acme/atlas'));
  assert.ok(repositoryReads.length >= 6);
  assert.ok(repositoryReads.every(([, , authorization]) => authorization === publicOAuth));
  const snapshot = await request('/snapshot/acme/atlas').then(r => r.json());
  assert.equal(snapshot.repoData.commits[0].sha, fullSha);
  assert.equal(snapshot.summary.headline, summary.headline);
  assert.equal(snapshot.repoData.coverage.commits, 'current');

  const analysis = await request('/commit/analyze', { signedName: true, method: 'POST', body: { owner: 'acme', repo: 'atlas', sha: fullSha } });
  assert.equal(analysis.status, 202);
  const { jobId } = await analysis.json();
  assert.ok(await processOneJob());
  const result = await request('/commit/acme/atlas/' + fullSha + '/analysis?job=' + jobId, { signedName: true }).then(r => r.json());
  assert.equal(result.headline, 'Update workflow');
  assert.equal((await readJob(atlas.key, jobId)).status, 'completed');
});

test('Public guide answers without a workspace and snapshot chat excludes member data', async () => {
  const messages = [{ role: 'user', content: 'How do I open a private repository?' }];
  const help = await request('/chat/help', { method: 'POST', body: { messages, modelOptions: { provider: 'guide' } } });
  assert.equal(help.status, 200);
  assert.match(await help.text(), /install the Respro GitHub App/);
  const body = { messages, repoUrl: 'acme/atlas' };
  const guest = await request('/chat/snapshot', { method: 'POST', body });
  assert.equal(guest.status, 200);
  assert.doesNotMatch(await guest.text(), /workflow\.md/);
  assert.equal((await request('/chat', { method: 'POST', body })).status, 401);
  assert.equal((await request('/chat/snapshot', { signedName: true, method: 'POST', body })).status, 403);
});

test('Code retrieval is scoped, opt-in and returns commit permalinks with streamed text', async () => {
  const settings = await request('/workspace/acme/atlas/settings', {
    signedName: true, method: 'PATCH', body: { indexCode: true, projectId: 'PVT_atlas', digestEnabled: true },
  });
  assert.equal(settings.status, 200);
  const source = { text: 'Atlas workflow uses a repository fixture', sha: fullSha, start: 1, end: 3 };
  await db.run('INSERT INTO file_embeddings (id, repo_id, filepath, content, vector_json) VALUES (?, ?, ?, ?, ?)', 'fixture-source', atlas.key, 'workflow.md', JSON.stringify(source), 'null');
  assert.equal((await withRepository(atlas, () => searchFiles('workflow'))).length, 1);
  assert.equal((await withRepository(publicAtlas, () => searchFiles('workflow'))).length, 0);
  const chat = await request('/chat', { signedName: true, method: 'POST', body: { repoUrl: 'acme/atlas', messages: [{ role: 'user', content: 'Explain workflow' }] } });
  const streamed = await chat.text();
  assert.match(streamed, /Atlas uses a GitHub workflow/);
  assert.match(streamed, new RegExp('/blob/' + fullSha + '/workflow.md#L1-L3'));
  const disable = await request('/workspace/acme/atlas/settings', { signedName: true, method: 'PATCH', body: { indexCode: false } });
  assert.equal(disable.status, 200);
  assert.equal((await withRepository(atlas, () => searchFiles('workflow'))).length, 0);
  assert.equal(await db.get('SELECT id FROM file_embeddings WHERE id=?', 'fixture-source'), undefined);
});

test('Workspace exports observed metrics and sends issue, Project and digest requests once', async () => {
  await withRepository(atlas, () => saveRecord('review', '27', { number: 27, firstReviewAt: new Date(Date.parse(pull.created_at) + 20 * 60000).toISOString() }));
  const csv = await request('/workspace/acme/atlas/metrics.csv', { signedName: true }).then(r => r.text());
  assert.match(csv, /first_review,30,20,20,1/);
  const issue = { requestId: randomUUID(), title: 'Track reviewer assignment', body: 'Follow up on PR #27.', addToProject: true };
  for (let index = 0; index < 2; index++) {
    assert.equal((await request('/workspace/acme/atlas/issues', { signedName: true, method: 'POST', body: issue })).status, 202);
  }
  assert.ok(await processOneJob());
  assert.equal(issueWrites, 1);
  assert.equal((await withRepository(atlas, () => readRecord('issue-request', issue.requestId))).projectState, 'added');
  const payload = { date: '2026-12-09' };
  await enqueue(atlas.key, 'digest', payload.date, payload);
  assert.ok(await processOneJob());
  await enqueue(atlas.key, 'digest', payload.date, payload);
  await enqueue(atlas.key, 'digest', 'duplicate-fixture', payload);
  assert.ok(await processOneJob());
  assert.equal(slackWrites, 1);
  const audit = await request('/workspace/acme/atlas/audit', { signedName: true }).then(r => r.json());
  assert.ok(audit.events.some(event => event.action === 'issue.created'));
});

test('Merge forecast distinguishes clean, conflicted and unavailable revisions using local Git', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'respro-git-test-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', '-C', dir, ...args], { encoding: 'utf8', windowsHide: true }).trim();
  try {
    git('init', '-q', '-b', 'main');
    await writeFile(path.join(dir, 'notes.txt'), 'baseline\n');
    git('add', 'notes.txt');
    git('commit', '-qm', 'baseline');
    const common = git('rev-parse', 'HEAD');
    git('switch', '-qc', 'review');
    await writeFile(path.join(dir, 'notes.txt'), 'review edit\n');
    git('commit', '-qam', 'review edit');
    const head = git('rev-parse', 'HEAD');
    assert.equal((await inspectMerge(dir, common, head)).state, 'clean');
    git('switch', '-q', 'main');
    await writeFile(path.join(dir, 'notes.txt'), 'main edit\n');
    git('commit', '-qam', 'main edit');
    const result = await inspectMerge(dir, git('rev-parse', 'HEAD'), head);
    assert.deepEqual(result, { state: 'conflict', files: ['notes.txt'] });
    assert.equal((await inspectMerge(dir, 'f'.repeat(40), head)).state, 'unavailable');
    assert.equal(checkWrites, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Advisory Checks are neutral, idempotent and anchored to current base and head', async () => {
  const jobId = await enqueue(atlas.key, 'pr-risk', 'fixture-check');
  const job = await claimJob();
  assert.equal(job.id, jobId);
  const risk = { number: 27, headSha, baseSha: fullSha, mergeState: 'conflict', overlaps: [], coverage: 'current' };
  const signal = new AbortController().signal;
  const repo = { ...atlas, token: 'fixture-install-101' };
  await withRepository(atlas, async () => {
    await publishRisk(repo, risk, signal, job);
    assert.equal(checkWrites, 0);
    const settings = await readRecord('settings', 'workspace');
    await saveRecord('settings', 'workspace', { ...settings, publishChecks: true });
    await publishRisk(repo, { ...risk, headSha: 'd'.repeat(40) }, signal, job);
    assert.equal(checkWrites, 0);
    await publishRisk(repo, risk, signal, job);
    await publishRisk(repo, risk, signal, job);
    assert.equal(checkWrites, 1);
    assert.equal(checkUpdates, 1);
  });
  await finishJob(job);
});

test('Installation removal blocks queued work and authenticated workspace reads', async () => {
  const event = await webhook('installation_repositories', {
    action: 'removed', installation: { id: 700 }, repositories_removed: [{ id: 101 }],
  });
  assert.equal(event.status, 202);
  assert.equal((await request('/workspace/acme/atlas', { signedName: true })).status, 404);
  assert.equal((await request('/snapshot/acme/atlas')).status, 200);
  const replay = await webhook('push', {
    ref: 'refs/heads/main', after: headSha, repository: repositories.atlas, installation: { id: 700 },
  });
  assert.equal(replay.status, 202);
  assert.equal((await db.get('SELECT active FROM repositories WHERE id = ?', atlas.key)).active, 0);
});

test('Readiness checks the worker heartbeat and metrics require an operator token', async () => {
  assert.equal((await request('/health/live')).status, 200);
  assert.equal((await request('/health/ready')).status, 503);
  const stop = startWorker({ concurrency: 1 });
  try {
    let response;
    for (let index = 0; index < 20; index++) {
      response = await request('/health/ready');
      if (response.ok) break;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.equal(response.status, 200);
    assert.equal((await request('/metrics')).status, 404);
    const metrics = await request('/metrics', { headers: { Authorization: 'Bearer fixture-metrics' } });
    assert.match(await metrics.text(), /respro_jobs|respro_http_requests_total/);
    assert.ok(gitHubCalls.some(([, path]) => path === '/app/installations/700/access_tokens'));
  } finally {
    await stop();
  }
});

test('Legacy SQLite import is scoped, repeatable and preserves task and playbook history', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'respro-legacy-'));
  const filename = path.join(dir, 'legacy.db');
  const legacy = new DatabaseSync(filename);
  const destination = { ...atlas, id: '104', key: '700:104', name: 'migrated' };
  const taskId = 'legacy-task';
  try {
    legacy.exec('CREATE TABLE boards (id TEXT PRIMARY KEY, data TEXT); CREATE TABLE projects (id TEXT PRIMARY KEY, data TEXT)');
    legacy.prepare('INSERT INTO boards VALUES (?, ?)').run('acme/legacy', JSON.stringify({
      tasks: [{ id: taskId, title: 'Legacy release', createdBy: 'octodev', assignee: 'octodev', column: 'done', deadline: '2026-01-01T12:00:00.000Z', linkedPR: '27' }],
      flags: [{ taskId, taskTitle: 'Legacy release', assignee: 'octodev' }],
    }));
    legacy.prepare('INSERT INTO projects VALUES (?, ?)').run('acme/legacy', JSON.stringify({
      repoFullName: 'acme/legacy', commits: [{ commitId: fullSha, author: 'octodev', timestamp: pull.updated_at, added: 'Historical summary' }],
    }));
    legacy.close();

    await registerRepository(destination);
    const imported = await importLegacy(filename, 'acme/legacy', destination);
    assert.deepEqual(imported, { tasks: 1, flags: 1, commits: 1, status: 'imported' });
    assert.equal((await importLegacy(filename, 'acme/legacy', destination)).status, 'already_imported');
    const board = await withRepository(destination, loadBoard);
    assert.equal(board.tasks[0].deadline, '2026-01-01');
    assert.equal(board.tasks[0].linkedPR, 27);
    assert.equal(board.tasks[0].creatorId, null);
    assert.equal((await withRepository(publicAtlas, loadBoard)).tasks.length, 0);
  } finally {
    if (legacy.isOpen) legacy.close();
    await rm(dir, { recursive: true, force: true });
  }
});
