import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import { config } from '../config.js';
import { currentRepository, parseRepoUrl } from './repositoryIdentity.js';

const exec = promisify(execFile);
const root = path.resolve(config.dataDir);

export class GitError extends Error {
  constructor(error) {
    super('Git could not complete the operation.');
    this.code = 'GIT_OPERATION_FAILED';
    this.exitCode = typeof error.code === 'number' ? error.code : null;
    this.output = error.stdout || '';
  }
}

export async function runGit(args, { cwd, token, maxBuffer = 2 * 1024 * 1024, signal } = {}) {
  const env = {};
  const allowed = new Set(['path', 'pathext', 'systemroot', 'windir', 'temp', 'tmp', 'tmpdir', 'systemdrive', 'comspec', 'programfiles', 'lang']);
  for (const [key, value] of Object.entries(process.env)) {
    if (allowed.has(key.toLowerCase())) env[key] = value;
  }
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    GIT_LFS_SKIP_SMUDGE: '1',
    GIT_PAGER: 'cat',
    GIT_CONFIG_COUNT: token ? '4' : '3',
    GIT_CONFIG_KEY_0: 'protocol.allow', GIT_CONFIG_VALUE_0: 'never',
    GIT_CONFIG_KEY_1: 'protocol.https.allow', GIT_CONFIG_VALUE_1: 'always',
    GIT_CONFIG_KEY_2: 'http.followRedirects', GIT_CONFIG_VALUE_2: 'false',
    ...(token ? {
      GIT_CONFIG_KEY_3: 'http.https://github.com/.extraHeader',
      GIT_CONFIG_VALUE_3: 'Authorization: Basic ' + Buffer.from('x-access-token:' + token).toString('base64'),
    } : {}),
  });
  try {
    return (await exec('git', args, {
      cwd, env, signal, maxBuffer, encoding: 'utf8', windowsHide: true, shell: false, timeout: 45000,
    })).stdout;
  } catch (error) {
    throw new GitError(error);
  }
}

export function clonePath() {
  const key = currentRepository().key;
  return path.join(root, createHash('sha256').update(key).digest('hex') + '.git');
}

export async function ensureClone(owner, repo, token, { refspecs, signal } = {}) {
  const target = parseRepoUrl(owner + '/' + repo);
  const cwd = clonePath();
  const url = 'https://github.com/' + target.owner + '/' + target.repo + '.git';
  await fs.mkdir(cwd, { recursive: true });
  // Keep only refs needed for the job. GitHub verifies and serves the requested refs and objects.
  await runGit(['init', '--bare', cwd], { signal });
  await runGit(['config', 'remote.origin.url', url], { cwd, signal });
  await runGit(['config', 'remote.origin.promisor', 'true'], { cwd, signal });
  await runGit(['config', 'remote.origin.partialclonefilter', 'blob:none'], { cwd, signal });
  await runGit(['fetch', '--depth=350', '--no-tags', '--no-recurse-submodules', '--filter=blob:none', 'origin', ...(refspecs || ['+HEAD:refs/respro/default'])], { cwd, token, signal });
  return cwd;
}
