import { GitError, ensureClone, runGit } from './cloneService.js';
import { commitSha } from './repositoryIdentity.js';

export async function simulatePullMerge(repository, pull, token, signal) {
  const base = commitSha(pull.baseSha, { full: true });
  const head = commitSha(pull.headSha, { full: true });
  const number = Number(pull.number);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Invalid pull request number');

  try {
    const cwd = await ensureClone(repository.owner, repository.name, token, {
      signal,
      refspecs: ['+' + base + ':refs/respro/base', '+refs/pull/' + number + '/head:refs/respro/pull'],
    });
    const actual = (await runGit(['rev-parse', '--verify', 'refs/respro/pull'], { cwd, signal })).trim();
    if (actual !== head) return { state: 'stale', files: [] };
    return await inspectMerge(cwd, base, head, token, signal);
  } catch {
    return { state: 'unavailable', files: [] };
  }
}

export async function inspectMerge(cwd, baseSha, headSha, token, signal) {
  const base = commitSha(baseSha, { full: true });
  const head = commitSha(headSha, { full: true });
  try {
    await runGit(['merge-tree', '--write-tree', '--name-only', '-z', base, head], { cwd, token, signal });
    return { state: 'clean', files: [] };
  } catch (error) {
    if (!(error instanceof GitError) || error.exitCode !== 1) return { state: 'unavailable', files: [] };
    const fields = error.output.split('\0');
    if (!/^[a-f0-9]{40}$/i.test(fields[0])) return { state: 'unavailable', files: [] };
    const boundary = fields.indexOf('', 1);
    return { state: 'conflict', files: boundary > 1 ? [...new Set(fields.slice(1, boundary))].slice(0, 25) : [] };
  }
}
