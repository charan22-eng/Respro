import { createHash } from 'node:crypto';
import { getDb } from './db.js';
import { runGit, ensureClone } from './cloneService.js';
import { commitSha, storedKey } from './repositoryIdentity.js';
import { cosineSimilarity, getEmbedding } from './embeddingService.js';
import { readRecord, saveRecord } from './repositoryStore.js';

const source = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|scala|cpp|[ch]|hpp|cs|swift|php|sh|sql|html|css|md)$/i;
const excluded = /(^|\/)(?:node_modules|vendor|dist|build|coverage|\.git|secrets?|credentials?)(\/|$)|(?:^|\/)(?:\.env|id_rsa|id_ed25519|credentials)(?:[./_-]|$)|\.(?:pem|key|pfx|p12)$/i;

export async function indexCodebase(repository, revision, signal) {
  const sha = commitSha(revision, { full: true });
  const settings = await readRecord('settings', 'workspace');
  if (!settings?.indexCode) return { state: 'disabled' };
  const existing = await readRecord('index', 'status');
  if (existing?.revision === sha) return existing;

  const cwd = await ensureClone(repository.owner, repository.name, repository.token, {
    refspecs: ['+' + sha + ':refs/respro/index'], signal,
  });
  const files = (await runGit(['ls-tree', '-r', '--name-only', '-z', sha], { cwd, signal })).split('\0')
    .filter(filename => filename && source.test(filename) && !excluded.test(filename));
  const chunks = [];
  for (const filename of files.slice(0, 80)) {
    if (signal.aborted) throw signal.reason;
    if (chunks.length >= 250) break;
    const object = sha + ':' + filename;
    const size = Number((await runGit(['cat-file', '-s', object], { cwd, token: repository.token, signal })).trim());
    if (!Number.isFinite(size) || size > 48000) continue;
    const content = await runGit(['show', object], { cwd, token: repository.token, signal, maxBuffer: 60000 });
    if (content.includes('\0')) continue;
    const lines = content.split(/\r?\n/);
    for (let first = 0; first < lines.length && chunks.length < 250; first += 30) {
      const text = lines.slice(first, first + 30).join('\n').slice(0, 4000);
      if (!text.trim()) continue;
      const vector = await getEmbedding(filename + '\n' + text, signal);
      const id = createHash('sha256').update(JSON.stringify([storedKey(), filename, first])).digest('hex');
      chunks.push({ id, filename, value: { text, sha, start: first + 1, end: Math.min(first + 30, lines.length) }, vector });
    }
  }

  const db = await getDb();
  const status = { state: 'ready', revision: sha, chunks: chunks.length, scope: 'supported_source_sample', fileLimit: 80, chunkLimit: 250, updatedAt: new Date().toISOString() };
  await db.transaction(async tx => {
    // Share the repository row lock with the settings update that purges the index.
    const live = await tx.run('UPDATE repositories SET active=active WHERE id=? AND active=1', storedKey());
    const latest = await readRecord('settings', 'workspace', tx);
    if (!latest?.indexCode || !live.changes || signal.aborted) return;
    await tx.run('DELETE FROM file_embeddings WHERE repo_id=?', storedKey());
    if (chunks.length) {
      const values = chunks.map(() => '(?, ?, ?, ?, ?)').join(', ');
      await tx.run('INSERT INTO file_embeddings (id, repo_id, filepath, content, vector_json) VALUES ' + values,
        ...chunks.flatMap(chunk => [chunk.id, storedKey(), chunk.filename, JSON.stringify(chunk.value), JSON.stringify(chunk.vector)]));
    }
    await saveRecord('index', 'status', status, tx);
  });
  return readRecord('index', 'status');
}

export async function searchFiles(query, signal) {
  const settings = await readRecord('settings', 'workspace');
  if (!settings?.indexCode) return [];
  const stopWords = new Set('how why can you what are the this that from does where and for explain give show with file files about'.split(' '));
  const terms = [...new Set(query.toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter(term => !stopWords.has(term)).slice(0, 10);
  const db = await getDb();
  if (!terms.length) return [];
  // The index is bounded at 250 chunks. Rank the full sample so semantic
  // matches and filename matches can surface even without a literal text hit.
  const rows = await db.all('SELECT filepath, content, vector_json FROM file_embeddings WHERE repo_id=? LIMIT 250', storedKey());
  if (!rows.length) return [];
  const vector = await getEmbedding(query, signal);
  return rows.map(row => {
    const source = JSON.parse(row.content);
    const text = (row.filepath + ' ' + source.text).toLowerCase();
    const score = terms.filter(term => text.includes(term)).length + cosineSimilarity(vector, JSON.parse(row.vector_json));
    return { ...source, filepath: row.filepath, score };
  }).filter(row => row.score >= 0.55).sort((a, b) => b.score - a.score).slice(0, 4);
}
