import { createSign } from 'node:crypto';
import { config } from '../config.js';
import { HttpError } from './http.js';
import { githubId, parseRepoUrl } from './repositoryIdentity.js';

const api = 'https://api.github.com';
const tokenCache = new Map();
const publicAuthorization = config.githubClientId && config.githubClientSecret
  ? 'Basic ' + Buffer.from(config.githubClientId + ':' + config.githubClientSecret).toString('base64')
  : null;
let publicAuthorizationRejectedUntil = 0;

function retryAfter(response) {
  const delay = response.headers.get('retry-after');
  const reset = response.headers.get('x-ratelimit-reset');
  if (delay && Number.isFinite(Number(delay))) return Math.max(1, Number(delay));
  if (delay && Number.isFinite(Date.parse(delay))) return Math.max(1, Math.ceil((Date.parse(delay) - Date.now()) / 1000));
  return reset ? Math.max(1, Number(reset) - Math.floor(Date.now() / 1000)) : 60;
}

export async function githubRequest(path, { token, method = 'GET', body, headers = {}, signal, allowEmpty = false } = {}) {
  const url = new URL(path, api);
  if (url.origin !== api) throw new Error('Unexpected GitHub API origin');
  const deadline = AbortSignal.timeout(12000);
  // Public repository reads can use the OAuth app's quota without borrowing a user's token.
  const usePublicAuthorization = !token && method === 'GET' && url.pathname.startsWith('/repos/') &&
    publicAuthorization && Date.now() >= publicAuthorizationRejectedUntil;
  const request = {
    method,
    headers: {
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'respro',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  };
  let response;
  try {
    response = await fetch(url, usePublicAuthorization
      ? { ...request, headers: { ...request.headers, Authorization: publicAuthorization } }
      : request);
    if (usePublicAuthorization && response.status === 401) {
      publicAuthorizationRejectedUntil = Date.now() + 60000;
      await response.body?.cancel();
      response = await fetch(url, request);
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new HttpError(503, 'GITHUB_UNAVAILABLE', 'GitHub did not respond. Try again shortly.');
  }
  if (response.status === 304) return { notModified: true, headers: response.headers };
  if (response.ok) {
    return { data: response.status === 204 ? null : await response.json(), headers: response.headers };
  }
  if (allowEmpty && response.status === 404) return { data: null, headers: response.headers };
  if (response.status === 429 || (response.status === 403 && (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after')))) {
    throw new HttpError(429, 'GITHUB_RATE_LIMIT', 'GitHub is rate limiting requests for this connection.', { retryAfter: retryAfter(response) });
  }
  if (response.status === 401) throw new HttpError(401, 'GITHUB_RECONNECT', 'GitHub rejected this credential. Reconnect GitHub.');
  if ([403, 404, 451].includes(response.status)) throw new HttpError(404, 'REPOSITORY_NOT_FOUND', 'GitHub could not provide access to that resource.');
  if (response.status === 409) throw new HttpError(409, 'GITHUB_CONFLICT', 'GitHub reported a conflict for this operation.');
  if (response.status === 422) throw new HttpError(422, 'GITHUB_VALIDATION', 'GitHub could not apply this operation with the current permissions or data.');
  throw new HttpError(503, 'GITHUB_UNAVAILABLE', 'GitHub could not complete the request.');
}

export async function githubData(path, options) {
  return (await githubRequest(path, options)).data;
}

export function githubRepoPath(owner, repo) {
  const target = parseRepoUrl(owner + '/' + repo);
  return '/repos/' + encodeURIComponent(target.owner) + '/' + encodeURIComponent(target.repo);
}

function appJwt() {
  if (!config.appEnabled) throw new HttpError(503, 'GITHUB_APP_UNCONFIGURED', 'The GitHub App is not configured.');
  const now = Math.floor(Date.now() / 1000);
  const base = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url') + '.' +
    Buffer.from(JSON.stringify({ iat: now - 60, exp: now + 540, iss: config.appId })).toString('base64url');
  try {
    return base + '.' + createSign('RSA-SHA256').update(base).sign(config.appKey, 'base64url');
  } catch {
    throw new HttpError(503, 'GITHUB_APP_KEY_INVALID', 'The GitHub App signing key is invalid.');
  }
}

export async function installationFor(owner, repo) {
  if (!config.appEnabled) return null;
  const result = await githubData(githubRepoPath(owner, repo) + '/installation', { token: appJwt(), allowEmpty: true });
  return result && !result.suspended_at ? githubId(result.id) : null;
}

export async function installationCredential(installationId, repositoryId) {
  const id = githubId(installationId);
  const repoId = githubId(repositoryId);
  const key = id + ':' + repoId;
  const cached = tokenCache.get(key);
  if (cached?.expires > Date.now() + 60000) return cached.token;

  const grant = await githubData('/app/installations/' + id + '/access_tokens', {
    token: appJwt(),
    method: 'POST',
    body: { repository_ids: [Number(repoId)] },
  });
  if (!grant?.token) throw new HttpError(503, 'GITHUB_CREDENTIAL_UNAVAILABLE', 'GitHub did not issue an installation credential.');
  for (const [id, credential] of tokenCache) {
    if (credential.expires <= Date.now()) tokenCache.delete(id);
  }
  if (tokenCache.size >= 500) tokenCache.delete(tokenCache.keys().next().value);
  tokenCache.set(key, { token: grant.token, expires: Date.parse(grant.expires_at) });
  return grant.token;
}

export function forgetInstallation(installationId) {
  for (const key of tokenCache.keys()) {
    if (key.startsWith(installationId + ':')) tokenCache.delete(key);
  }
}
