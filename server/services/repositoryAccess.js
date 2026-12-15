import { config } from '../config.js';
import { getDb } from './db.js';
import { githubData, githubRepoPath, installationCredential, installationFor } from './githubClient.js';
import { githubId, parseRepoUrl, repositoryKey, withRepository } from './repositoryIdentity.js';
import { userToken } from './sessionService.js';
import { asyncRoute, HttpError } from './http.js';

export function publicRepository(repository) {
  const { key, id, owner, name, private: isPrivate, installationId, role, defaultBranch, url } = repository;
  return { key, id, owner, name, private: isPrivate, installationId, role, defaultBranch, url };
}

export async function registerRepository(repository, db) {
  db ??= await getDb();
  const { key, id, installationId, owner, name, role, ...details } = publicRepository(repository);
  const result = await db.run(
    'INSERT INTO repositories (id, github_id, installation_id, owner, name, data, active, updated_at) ' +
    'SELECT ?, ?, ?, ?, ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM repository_revocations WHERE id IN (?, ?)) ' +
    'ON CONFLICT (id) DO UPDATE SET owner=excluded.owner, name=excluded.name, data=excluded.data, active=1, updated_at=excluded.updated_at ' +
    'WHERE repositories.active = 1',
    key, id, installationId, owner, name, JSON.stringify(details), Date.now(), key, 'installation:' + installationId,
  );
  return result.changes === 1;
}

export async function getRegisteredRepository(key, db) {
  db ??= await getDb();
  const row = await db.get('SELECT * FROM repositories WHERE id = ? AND active = 1', key);
  if (!row) return null;
  return { ...JSON.parse(row.data), key: row.id, id: row.github_id, owner: row.owner, name: row.name, installationId: row.installation_id };
}

function descriptor(meta, installationId, role) {
  if (!meta?.id || !meta.full_name) throw new HttpError(502, 'GITHUB_INVALID_DATA', 'GitHub returned incomplete repository metadata.');
  const { owner, repo } = parseRepoUrl(meta.full_name);
  const id = githubId(meta.id);
  return {
    key: repositoryKey(id, installationId), id, owner, name: repo, installationId, role,
    private: meta.private !== false, defaultBranch: meta.default_branch || 'main',
    url: 'https://github.com/' + owner + '/' + repo,
  };
}

export async function authorizeRepository(req, target, minimumRole = 'viewer') {
  const source = parseRepoUrl(target);
  const viewer = req.session?.user;
  if (minimumRole !== 'viewer' && !viewer) throw new HttpError(401, 'SIGN_IN_REQUIRED', 'Sign in with GitHub to use this feature.');
  const token = userToken(req);
  const meta = await githubData(githubRepoPath(source.owner, source.repo), { token });
  if (meta.private !== false && !token) throw new HttpError(404, 'REPOSITORY_NOT_FOUND', 'GitHub could not provide access to that repository.');
  const permissions = meta.permissions || {};
  const role = viewer && permissions.admin ? 'admin'
    : viewer && (permissions.push || permissions.maintain) ? 'editor'
    : viewer && (permissions.triage || meta.private) ? 'member' : 'viewer';
  const level = { viewer: 0, member: 1, editor: 2, admin: 3 };
  if (level[role] < level[minimumRole]) throw new HttpError(403, 'REPOSITORY_ACCESS_DENIED', 'Your GitHub repository permissions do not allow this action.');
  const canonical = parseRepoUrl(meta.full_name);
  const installationId = role === 'viewer' ? null : await installationFor(canonical.owner, canonical.repo);
  if (meta.private !== false && !installationId) {
    throw new HttpError(403, 'INSTALLATION_REQUIRED', 'Install the GitHub App on this private repository to continue.');
  }
  // Keep public browsing separate from any data collected with installation access.
  const repository = descriptor(meta, installationId, role);
  if (!await registerRepository(repository)) throw new HttpError(404, 'REPOSITORY_DISCONNECTED', 'This repository connection was removed.');
  return { ...repository, token, actor: viewer?.id ? String(viewer.id) : null, login: viewer?.login || null };
}

export function repoAccess(role = 'viewer', target = req => req.params.owner + '/' + req.params.repo) {
  return asyncRoute(async (req, _res, next) => {
    const repository = await authorizeRepository(req, target(req), role);
    req.repository = repository;
    withRepository(repository, next);
  });
}

export async function workerRepository(key) {
  const repository = await getRegisteredRepository(key);
  if (!repository) throw new HttpError(404, 'REPOSITORY_DISCONNECTED', 'The repository connection was removed.');
  const token = repository.installationId ? await installationCredential(repository.installationId, repository.id) : null;
  const meta = await githubData(githubRepoPath(repository.owner, repository.name), { token });
  if (String(meta?.id) !== repository.id || (!repository.installationId && meta.private !== false)) {
    throw new HttpError(404, 'REPOSITORY_DISCONNECTED', 'The repository identity or visibility changed.');
  }
  const refreshed = descriptor(meta, repository.installationId, 'viewer');
  if (!await registerRepository(refreshed)) throw new HttpError(404, 'REPOSITORY_DISCONNECTED', 'This repository connection was removed.');
  return { ...refreshed, token };
}

export function repositoryFromDelivery(data, installationId) {
  if (data.private !== false && !installationId) throw new HttpError(400, 'INSTALLATION_REQUIRED', 'Private repository events require an installation.');
  if (config.appEnabled && !installationId) throw new HttpError(400, 'INSTALLATION_REQUIRED', 'GitHub App deliveries must identify an installation.');
  return descriptor(data, installationId, 'viewer');
}
