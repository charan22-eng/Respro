
const root = '/api';
let csrfToken;

const repoPath = (prefix, owner, repo) => '/' + prefix + '/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo);

async function api(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(root + path, {
    method, signal,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(method !== 'GET' && csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error || 'The repository service is unavailable.');
    error.data = data;
    error.response = { data };
    error.status = response.status;
    throw error;
  }
  return response;
}

async function json(path, options) {
  return (await api(path, options)).json();
}

export async function getAuthUser() {
  const data = await json('/auth/user');
  csrfToken = data.csrfToken;
  return data;
}

export function githubLoginUrl() {
  return root + '/auth/github?' + new URLSearchParams({ return_to: window.location.pathname + window.location.search });
}

export function getAuthRepos(page = 1) {
  return json('/auth/repos?page=' + page);
}

export async function logout() {
  const result = await json('/auth/logout', { method: 'POST' });
  csrfToken = undefined;
  return result;
}

export function fetchPulseData(repoUrl, forceRefresh = false) {
  return json('/pulse', { method: 'POST', body: { repoUrl, forceRefresh } });
}

export function getSnapshot(owner, repo, signal) {
  return json(repoPath('snapshot', owner, repo), { signal });
}

export function subscribeToUpdates(owner, repo, onEvent, { after } = {}) {
  const query = after ? '?' + new URLSearchParams({ after }) : '';
  const stream = new EventSource(root + repoPath('events', owner, repo) + query);
  const types = ['connected', 'repository_synced', 'summary', 'new_event', 'job_status', 'team_updated',
    'board_task_moved', 'board_updated', 'commit_analyzed', 'playbook_updated', 'background_analysis_completed'];
  for (const type of types) {
    stream.addEventListener(type, event => onEvent(type, JSON.parse(event.data)));
  }
  stream.onerror = () => onEvent('error', {});
  return () => stream.close();
}

export const listChatModels = signal => json('/chat/models', { signal });

export async function sendChatMessage(messages, repoUrl, onChunk, signal, modelOptions, snapshotOnly) {
  const conversation = messages.filter(message => !message.isError).slice(-7).map(({ role, content }) => ({ role, content: content.slice(0, 3500) }));
  if (conversation[0]?.role === 'assistant') conversation.shift();
  const path = !repoUrl ? '/chat/help' : snapshotOnly ? '/chat/snapshot' : '/chat';
  const response = await api(path, { method: 'POST', body: { messages: conversation, repoUrl, modelOptions }, signal });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const frame = JSON.parse(line.slice(5));
        if (frame.error) throw new Error(frame.error);
        if (frame.chunk) {
          text += frame.chunk;
          onChunk(frame.chunk, text);
        }
        if (frame.done) return { answer: frame.fullResponse ?? text, sources: frame.sources || [] };
      }
      if (done) throw new Error('The connection closed before the answer finished.');
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function analyzeCommit(owner, repo, sha, signal) {
  const initial = await api('/commit/analyze', { method: 'POST', body: { owner, repo, sha }, signal });
  const result = await initial.json();
  if (initial.status !== 202) return result;
  const path = repoPath('commit', owner, repo) + '/' + encodeURIComponent(sha) + '/analysis?' + new URLSearchParams({ job: result.jobId });
  for (let attempt = 0; attempt < 35; attempt++) {
    signal?.throwIfAborted();
    await new Promise(resolve => window.setTimeout(resolve, attempt < 3 ? 2000 : 6000));
    const response = await api(path, { signal });
    if (response.status !== 202) return response.json();
  }
  throw new Error('Analysis is still queued. Check again in a moment.');
}

export function fetchContributorCommits(owner, repo, username) {
  return json(repoPath('repos', owner, repo) + '/contributors/' + encodeURIComponent(username) + '/commits');
}
export function fetchPlaybook(owner, repo) {
  return json(repoPath('playbook', owner, repo));
}
export function getPlaybookCommit(owner, repo, sha) {
  return json(repoPath('playbook', owner, repo) + '/commit/' + encodeURIComponent(sha));
}
export function getCommitsAnalysisStatus(owner, repo) {
  return json(repoPath('playbook', owner, repo) + '/commits/status');
}
export function startBackgroundAnalysis(owner, repo) {
  return json(repoPath('playbook', owner, repo) + '/analyze', { method: 'POST' });
}
export function getCollisions(owner, repo, signal) {
  return json(repoPath('collisions', owner, repo), { signal });
}
export function setCollisionReviewed(owner, repo, collisionId, reviewed) {
  return json(repoPath('collisions', owner, repo) + (reviewed ? '/resolve' : '/unresolve'), { method: 'POST', body: { collisionId } });
}
export function getHealthCheckup(owner, repo) {
  return json(repoPath('health', owner, repo));
}

export function getBoard(owner, repo) {
  return json(repoPath('board', owner, repo));
}
export function getContributorFlags(owner, repo, username) {
  return json(repoPath('board', owner, repo) + '/flags/' + encodeURIComponent(username));
}
export function createTask(owner, repo, taskData) {
  return json(repoPath('board', owner, repo) + '/tasks', { method: 'POST', body: taskData });
}
export function updateTask(owner, repo, taskId, updates) {
  return json(repoPath('board', owner, repo) + '/tasks/' + encodeURIComponent(taskId), { method: 'PATCH', body: updates });
}
export function deleteTask(owner, repo, taskId, version) {
  return json(repoPath('board', owner, repo) + '/tasks/' + encodeURIComponent(taskId), { method: 'DELETE', body: { version } });
}
export function moveTask(owner, repo, taskId, column, version) {
  return json(repoPath('board', owner, repo) + '/tasks/' + encodeURIComponent(taskId) + '/move', { method: 'PATCH', body: { column, version } });
}

export function workspaceUrl(owner, repo, child = '') {
  return root + repoPath('workspace', owner, repo) + child;
}
export function workspaceRequest(owner, repo, child = '', options) {
  return json(repoPath('workspace', owner, repo) + child, options);
}
