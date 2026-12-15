import { createHash, randomUUID } from 'node:crypto';
import { getDb } from './db.js';
import { HttpError } from './http.js';

const leaseLength = 120000;
const maxAttempts = 5;

export function jobId(repositoryId, kind, unique) {
  return createHash('sha256').update(JSON.stringify([repositoryId, kind, unique])).digest('hex');
}

export async function enqueue(repositoryId, kind, unique, payload = {}, { db, availableAt = Date.now(), retryFailed = false } = {}) {
  db ??= await getDb();
  const id = jobId(repositoryId, kind, unique);
  await db.run(
    'INSERT INTO jobs (id, repository_id, kind, payload, status, available_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
    id, repositoryId, kind, JSON.stringify(payload), 'queued', availableAt, Date.now(),
  );
  if (retryFailed) {
    await db.run("UPDATE jobs SET status='queued', attempts=0, available_at=?, updated_at=?, last_error=NULL WHERE id=? AND status='failed'", availableAt, Date.now(), id);
  }
  return id;
}

export async function claimJob(now = Date.now()) {
  const db = await getDb();
  return db.transaction(async tx => {
    const row = await tx.get(
      'SELECT j.* FROM jobs j WHERE ((j.status IN (\'queued\', \'retry\') AND j.available_at <= ?) OR (j.status = \'running\' AND j.lease_until <= ?)) ' +
      'AND NOT EXISTS (SELECT 1 FROM repository_locks r WHERE r.repository_id = j.repository_id AND r.expires_at > ?) ' +
      'ORDER BY j.available_at, j.id LIMIT 1',
      now, now, now,
    );
    if (!row) return null;

    const lease = randomUUID();
    const acquired = await tx.get(
      'INSERT INTO repository_locks (repository_id, lease, expires_at) VALUES (?, ?, ?) ' +
      'ON CONFLICT (repository_id) DO UPDATE SET lease=excluded.lease, expires_at=excluded.expires_at ' +
      'WHERE repository_locks.expires_at <= ? RETURNING repository_id',
      row.repository_id, lease, now + leaseLength, now,
    );
    if (!acquired) return null;
    if (row.attempts >= maxAttempts) {
      await tx.run("UPDATE jobs SET status = 'failed', lease_until = 0, lease_owner = NULL, last_error = ?, updated_at = ? WHERE id = ?", 'LEASE_EXPIRED', now, row.id);
      await tx.run('DELETE FROM repository_locks WHERE repository_id = ? AND lease = ?', row.repository_id, lease);
      return null;
    }

    const changed = await tx.run(
      "UPDATE jobs SET status='running', attempts=attempts + 1, lease_until=?, lease_owner=?, updated_at=? WHERE id=? AND ((status IN ('queued', 'retry') AND available_at <= ?) OR (status='running' AND lease_until <= ?))",
      now + leaseLength, lease, now, row.id, now, now,
    );
    if (!changed.changes) {
      await tx.run('DELETE FROM repository_locks WHERE repository_id = ? AND lease = ?', row.repository_id, lease);
      return null;
    }
    return { id: row.id, repositoryId: row.repository_id, kind: row.kind, payload: JSON.parse(row.payload), attempts: row.attempts + 1, lease };
  });
}

export async function keepLease(job) {
  const db = await getDb();
  const now = Date.now();
  return db.transaction(async tx => {
    const locked = await tx.run('UPDATE repository_locks SET expires_at = ? WHERE repository_id = ? AND lease = ? AND expires_at > ?', now + leaseLength, job.repositoryId, job.lease, now);
    if (locked.changes !== 1) return false;
    const renewed = await tx.run("UPDATE jobs SET lease_until = ? WHERE id = ? AND lease_owner = ? AND status = 'running'", now + leaseLength, job.id, job.lease);
    return renewed.changes === 1;
  });
}

export async function assertLease(job) {
  const db = await getDb();
  const row = await db.get('SELECT l.lease FROM repository_locks l JOIN repositories r ON r.id=l.repository_id AND r.active=1 WHERE l.repository_id = ? AND l.expires_at > ?', job.repositoryId, Date.now());
  if (row?.lease !== job.lease) throw new HttpError(409, 'JOB_LEASE_EXPIRED', 'The worker no longer owns this job.');
}

export async function finishJob(job, error) {
  const db = await getDb();
  const now = Date.now();
  const retry = error && job.attempts < maxAttempts && (!error.status || error.status === 429 || error.status >= 500);
  const delay = retry ? Math.min(60 * 60, Math.max(5 * 2 ** job.attempts, error.retryAfter || 0)) * 1000 : 0;
  const status = !error ? 'completed' : retry ? 'retry' : 'failed';
  const code = error?.code || (error ? 'JOB_FAILED' : null);
  return db.transaction(async tx => {
    // Updating the lease row first matches the ordering used by claim and renewal.
    const owned = await tx.run('UPDATE repository_locks SET expires_at=expires_at WHERE repository_id=? AND lease=? AND expires_at>?', job.repositoryId, job.lease, now);
    if (!owned.changes) return 'expired';
    const updated = await tx.run(
      'UPDATE jobs SET status=?, last_error=?, updated_at=?, available_at=?, lease_owner=NULL, lease_until=0 WHERE id=? AND lease_owner=? AND lease_until>?',
      status, code, now, now + delay, job.id, job.lease, now,
    );
    await tx.run('DELETE FROM repository_locks WHERE repository_id = ? AND lease = ?', job.repositoryId, job.lease);
    return updated.changes ? status : 'expired';
  });
}

export async function repositoryJobs(repositoryId) {
  const db = await getDb();
  const rows = await db.all("SELECT id, kind, status, attempts, last_error, updated_at FROM jobs WHERE repository_id = ? AND kind <> 'webhook' ORDER BY updated_at DESC LIMIT 60", repositoryId);
  return rows.map(row => ({
    id: row.id, kind: row.kind, status: row.status, attempts: row.attempts,
    errorCode: row.last_error, updatedAt: new Date(Number(row.updated_at)).toISOString(),
  }));
}

export async function latestJob(repositoryId, kind) {
  const db = await getDb();
  const row = await db.get("SELECT id, status, last_error, available_at FROM jobs WHERE repository_id=? AND kind=? ORDER BY CASE WHEN status IN ('queued', 'retry', 'running') THEN 0 ELSE 1 END, updated_at DESC LIMIT 1", repositoryId, kind);
  return row ? { id: row.id, status: row.status, errorCode: row.last_error, availableAt: Number(row.available_at) } : null;
}

export async function readJob(repositoryId, id) {
  const db = await getDb();
  return db.get('SELECT kind, status, last_error FROM jobs WHERE repository_id=? AND id=?', repositoryId, id);
}
