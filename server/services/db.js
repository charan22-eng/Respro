import '../config.js';
import { DatabaseSync } from 'node:sqlite';
import platform from 'pg';
import { Mutex } from 'async-mutex';
import { config } from '../config.js';

const { Pool } = platform;
let databasePromise;

const schema = idType => `
  CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS file_embeddings (id TEXT PRIMARY KEY, repo_id TEXT NOT NULL, filepath TEXT NOT NULL, content TEXT NOT NULL, vector_json TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS file_embeddings_repo ON file_embeddings (repo_id);
  CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, expires_at BIGINT NOT NULL, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
  CREATE TABLE IF NOT EXISTS repositories (
    id TEXT PRIMARY KEY, github_id TEXT NOT NULL, installation_id TEXT, active INTEGER NOT NULL DEFAULT 1,
    owner TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL, updated_at BIGINT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS repositories_installation ON repositories (installation_id, active);
  CREATE TABLE IF NOT EXISTS repository_revocations (id TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS snapshots (
    repository_id TEXT PRIMARY KEY, version TEXT NOT NULL, data TEXT NOT NULL, updated_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS webhook_deliveries (
    id TEXT PRIMARY KEY, event_type TEXT NOT NULL, received_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY, repository_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL,
    status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, available_at BIGINT NOT NULL,
    lease_until BIGINT NOT NULL DEFAULT 0, lease_owner TEXT, last_error TEXT, updated_at BIGINT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS jobs_pending ON jobs (status, available_at, lease_until);
  CREATE INDEX IF NOT EXISTS jobs_repository ON jobs (repository_id, status);
  CREATE TABLE IF NOT EXISTS repository_locks (
    repository_id TEXT PRIMARY KEY, lease TEXT NOT NULL, expires_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS repository_events (
    sequence ${idType}, repository_id TEXT NOT NULL, event_type TEXT NOT NULL, data TEXT NOT NULL, created_at BIGINT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS repository_events_sequence ON repository_events (repository_id, sequence);
  CREATE TABLE IF NOT EXISTS repository_records (
    repository_id TEXT NOT NULL, kind TEXT NOT NULL, record_id TEXT NOT NULL, data TEXT NOT NULL, updated_at BIGINT NOT NULL,
    PRIMARY KEY (repository_id, kind, record_id)
  );
  CREATE INDEX IF NOT EXISTS repository_records_recent ON repository_records (repository_id, kind, updated_at);
  CREATE TABLE IF NOT EXISTS tasks (
    repository_id TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL, updated_at BIGINT NOT NULL,
    PRIMARY KEY (repository_id, id)
  );
  CREATE TABLE IF NOT EXISTS task_flags (
    repository_id TEXT NOT NULL, task_id TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (repository_id, task_id)
  );
  CREATE TABLE IF NOT EXISTS rate_buckets (
    id TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS worker_heartbeats (
    id TEXT PRIMARY KEY, updated_at BIGINT NOT NULL
  );
`;

function pgQueries(client) {
  const query = (sql, args) => {
    let index = 0;
    return client.query(sql.replace(/\?/g, () => '$' + ++index), args);
  };
  return {
    get: async (sql, ...args) => (await query(sql, args)).rows[0],
    all: async (sql, ...args) => (await query(sql, args)).rows,
    run: async (sql, ...args) => ({ changes: (await query(sql, args)).rowCount }),
    exec: sql => client.query(sql),
  };
}

async function openDatabase() {
  if (config.databaseUrl) {
    const pool = new Pool({ connectionString: config.databaseUrl, max: 10, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
    pool.on('error', error => console.error(JSON.stringify({ level: 'error', event: 'database_pool_error', code: error.code })));
    try {
      const client = await pool.connect();
      try {
        // PostgreSQL DDL initialization must be serialized across API and worker starts.
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(1899012176)');
        await client.query(schema('BIGSERIAL PRIMARY KEY'));
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      await pool.end();
      throw error;
    }
    return {
      ...pgQueries(pool),
      async transaction(fn) {
        const connection = await pool.connect();
        try {
          await connection.query('BEGIN');
          const result = await fn(pgQueries(connection));
          await connection.query('COMMIT');
          return result;
        } catch (error) {
          await connection.query('ROLLBACK').catch(() => {});
          throw error;
        } finally {
          connection.release();
        }
      },
      close: () => pool.end(),
    };
  }

  const db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec(schema('INTEGER PRIMARY KEY AUTOINCREMENT'));
  const local = {
    get: (sql, ...args) => db.prepare(sql).get(...args),
    all: (sql, ...args) => db.prepare(sql).all(...args),
    run: (sql, ...args) => db.prepare(sql).run(...args),
    exec: sql => db.exec(sql),
  };
  const mutex = new Mutex();
  return {
    get: (...args) => mutex.runExclusive(() => local.get(...args)),
    all: (...args) => mutex.runExclusive(() => local.all(...args)),
    run: (...args) => mutex.runExclusive(() => local.run(...args)),
    exec: (...args) => mutex.runExclusive(() => local.exec(...args)),
    transaction: fn => mutex.runExclusive(async () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(local);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }),
    close: () => db.close(),
  };
}

export function getDb() {
  databasePromise ??= openDatabase().catch(error => {
    databasePromise = undefined;
    throw error;
  });
  return databasePromise;
}

export async function closeDb() {
  if (!databasePromise) return;
  const db = await databasePromise;
  databasePromise = undefined;
  await db.close();
}
