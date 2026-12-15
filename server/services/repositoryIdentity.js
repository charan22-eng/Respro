import { AsyncLocalStorage } from 'node:async_hooks';
import { HttpError } from './http.js';

const repositoryScope = new AsyncLocalStorage();

export function parseRepoUrl(input) {
  const invalid = () => new HttpError(400, 'INVALID_REPOSITORY', 'Enter owner/repository or a GitHub repository URL.');
  if (typeof input !== 'string' || input.length > 220) throw invalid();
  let value = input.trim();
  if (value.toLowerCase().startsWith('github.com/')) value = 'https://' + value;
  if (value.includes('://')) {
    let url;
    try {
      url = new URL(value);
    } catch {
      throw invalid();
    }
    if (url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash) throw invalid();
    value = url.pathname.slice(1).replace(/\/$/, '');
  }
  const pair = value.split('/');
  if (pair.length !== 2) throw invalid();
  const [owner, rawRepo] = pair;
  const repo = rawRepo.replace(/\.git$/i, '');
  if (!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(owner) || !/^[a-z0-9._-]{1,100}$/i.test(repo) || repo === '.' || repo === '..') throw invalid();
  return { owner, repo };
}

export function githubId(value) {
  const id = String(value ?? '');
  if (!/^[1-9][0-9]{0,19}$/.test(id)) throw new HttpError(400, 'INVALID_GITHUB_ID', 'GitHub did not provide a valid identifier.');
  return id;
}

export function commitSha(value, { full = false } = {}) {
  if (typeof value !== 'string' || !(full ? /^[a-f0-9]{40}$/i : /^[a-f0-9]{7,40}$/i).test(value)) {
    throw new HttpError(400, 'INVALID_COMMIT', 'Enter a valid commit SHA.');
  }
  return value.toLowerCase();
}

export function repositoryKey(id, installationId) {
  return [installationId ? githubId(installationId) : 'public', githubId(id)].join(':');
}

export function withRepository(repository, fn) {
  return repositoryScope.run(repository, fn);
}

export function currentRepository() {
  const repository = repositoryScope.getStore();
  if (!repository) throw new Error('A verified repository context is required');
  return repository;
}

export function storedKey() {
  return currentRepository().key;
}
