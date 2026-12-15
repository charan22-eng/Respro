import { randomUUID } from 'node:crypto';
import { getDb } from './db.js';
import { storedKey } from './repositoryIdentity.js';

export async function readRecord(kind, id, db) {
  db ??= await getDb();
  const row = await db.get('SELECT data FROM repository_records WHERE repository_id = ? AND kind = ? AND record_id = ?', storedKey(), kind, id);
  return row ? JSON.parse(row.data) : null;
}

export async function saveRecord(kind, id, value, db, updatedAt = Date.now()) {
  db ??= await getDb();
  await db.run(
    'INSERT INTO repository_records (repository_id, kind, record_id, data, updated_at) VALUES (?, ?, ?, ?, ?) ' +
    'ON CONFLICT (repository_id, kind, record_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at ' +
    'WHERE repository_records.updated_at <= excluded.updated_at',
    storedKey(), kind, id, JSON.stringify(value), updatedAt,
  );
}

export async function listRecords(kind, limit = 100, since = 0, db) {
  db ??= await getDb();
  const rows = await db.all(
    'SELECT data FROM repository_records WHERE repository_id = ? AND kind = ? AND updated_at >= ? ORDER BY updated_at DESC, record_id DESC LIMIT ?',
    storedKey(), kind, since, limit,
  );
  return rows.map(row => JSON.parse(row.data));
}

export async function audit(action, actor, meta = {}, db) {
  await saveRecord('audit', randomUUID(), { action, actor: actor || 'system', ...meta, date: new Date().toISOString() }, db);
}

export async function readSnapshot(db) {
  db ??= await getDb();
  const row = await db.get('SELECT data, version, updated_at FROM snapshots WHERE repository_id = ?', storedKey());
  if (!row) return null;
  return { ...JSON.parse(row.data), version: row.version, updatedAt: Number(row.updated_at) };
}

export async function saveSnapshot(data, version, db) {
  db ??= await getDb();
  await db.run(
    'INSERT INTO snapshots (repository_id, data, version, updated_at) VALUES (?, ?, ?, ?) ' +
    'ON CONFLICT (repository_id) DO UPDATE SET data=excluded.data, version=excluded.version, updated_at=excluded.updated_at',
    storedKey(), JSON.stringify(data), version, Date.now(),
  );
}
