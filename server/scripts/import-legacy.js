
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { closeDb, getDb } from '../services/db.js';
import { workerRepository } from '../services/repositoryAccess.js';
import { parseRepoUrl, withRepository } from '../services/repositoryIdentity.js';
import { audit, readRecord, saveRecord } from '../services/repositoryStore.js';

function readLegacyTable(database, table, slug) {
  const exists = database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
  if (!exists) return null;
  const row = database.prepare('SELECT data FROM ' + table + ' WHERE lower(id)=lower(?)').get(slug);
  return row ? JSON.parse(row.data) : null;
}

export async function importLegacy(filename, slug, target, playbookFile) {
  const { owner, repo } = parseRepoUrl(slug);
  const expected = (owner + '/' + repo).toLowerCase();
  const source = new DatabaseSync(filename, { readOnly: true });
  let board;
  let playbook;
  try {
    board = readLegacyTable(source, 'boards', expected);
    playbook = readLegacyTable(source, 'projects', expected);
  } finally {
    source.close();
  }
  if (!playbook && playbookFile) playbook = JSON.parse(await readFile(playbookFile, 'utf8'));
  if (playbook && playbook.repoFullName?.toLowerCase() !== expected) throw new Error('The source playbook does not name the specified repository.');
  if (!board && !playbook) throw new Error('No historical data was found for the specified repository.');

  const db = await getDb();
  return withRepository(target, () => db.transaction(async tx => {
    if (await readRecord('migration', expected, tx)) return { tasks: 0, flags: 0, commits: 0, status: 'already_imported' };
    const registered = await tx.get('SELECT 1 FROM repositories WHERE id=? AND active=1', target.key);
    if (!registered) throw new Error('Register the installed destination repository before importing.');
    const results = { tasks: 0, flags: 0, commits: 0, status: 'imported' };
    for (const task of board?.tasks || []) {
      if (typeof task.id !== 'string' || typeof task.title !== 'string') continue;
      const next = {
        ...task, deadline: typeof task.deadline === 'string' ? task.deadline.slice(0, 10) : null,
        linkedPR: Number.isSafeInteger(Number(task.linkedPR)) && Number(task.linkedPR) > 0 ? Number(task.linkedPR) : null,
        creatorId: null,
      };
      const row = await tx.run('INSERT INTO tasks (repository_id, id, version, data, updated_at) VALUES (?, ?, 1, ?, ?) ON CONFLICT DO NOTHING',
        target.key, task.id, JSON.stringify(next), Date.parse(task.updatedAt) || Date.now());
      results.tasks += row.changes;
    }
    for (const flag of board?.flags || []) {
      if (typeof flag.taskId !== 'string') continue;
      const row = await tx.run('INSERT INTO task_flags (repository_id, task_id, data) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', target.key, flag.taskId, JSON.stringify(flag));
      results.flags += row.changes;
    }
    if (Array.isArray(playbook?.commits)) {
      const row = await tx.get('SELECT data FROM projects WHERE id=?', target.key);
      const stored = row ? JSON.parse(row.data) : null;
      const byId = new Map((stored?.commits || []).map(commit => [commit.commitId, commit]));
      for (const item of playbook.commits) {
        if (!/^[a-f0-9]{40}$/i.test(item.commitId || '')) continue;
        const newer = byId.get(item.commitId);
        if (newer?.analyzedAt) continue;
        const historical = {
          ...item, ...newer, filesChanged: item.filesChanged || newer?.filesChanged || [],
          analyzedAt: item.analyzedAt || (item.added ? item.timestamp || new Date().toISOString() : undefined),
        };
        byId.set(item.commitId, historical);
        results.commits++;
      }
      const commits = [...byId.values()].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)).slice(-1500);
      const data = {
        ...playbook, ...stored, repoFullName: target.owner + '/' + target.name, commits, totalCommitsTracked: commits.length,
      };
      await tx.run('INSERT INTO projects (id, data) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data=excluded.data', target.key, JSON.stringify(data));
    }
    await saveRecord('migration', expected, results, tx);
    await audit('legacy.imported', null, results, tx);
    return results;
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [, , filename, slug, repositoryKey, playbook] = process.argv;
    if (!filename || !slug || !/^[1-9]\d*:[1-9]\d*$/.test(repositoryKey || '')) {
      throw new Error('Usage: npm run import-legacy -- <source.db> <legacyOwner/repository> <installationId:repositoryId> [legacy-playbook.json]');
    }
    const destination = await workerRepository(repositoryKey);
    console.log(JSON.stringify(await importLegacy(filename, slug, destination, playbook)));
  } catch (error) {
    console.error(error.message || 'Import failed.');
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}
