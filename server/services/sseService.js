import { getDb } from './db.js';
import { log } from './http.js';
import { storedKey } from './repositoryIdentity.js';

const subscribers = new Map();

export async function broadcast(_owner, _repo, eventType, data, db) {
  db ??= await getDb();
  await db.run(
    'INSERT INTO repository_events (repository_id, event_type, data, created_at) VALUES (?, ?, ?, ?)',
    storedKey(), eventType, JSON.stringify(data), Date.now(),
  );
}

export async function eventCursor(db) {
  db ??= await getDb();
  const row = await db.get('SELECT MAX(sequence) AS cursor FROM repository_events WHERE repository_id = ?', storedKey());
  return String(row?.cursor || 0);
}

export async function streamRepositoryEvents(req, res) {
  const key = storedKey();
  const subject = String(req.session?.user?.id || req.ip);
  const connections = subscribers.get(subject) || 0;
  if (connections >= 4) return res.status(429).json({ code: 'STREAM_LIMIT', error: 'Close a repository tab before opening another live connection.' });
  let cursor = String(req.get('last-event-id') || req.query.after || '');
  if (!/^\d{1,18}$/.test(cursor)) cursor = await eventCursor();

  const db = await getDb();
  subscribers.set(subject, connections + 1);
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'private, no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write('event: connected\ndata: {}\n\n');
  let closed = false;
  let timer;
  const expires = setTimeout(() => res.end(), 60000);
  res.on('close', () => {
    closed = true;
    clearTimeout(expires);
    clearTimeout(timer);
    const count = subscribers.get(subject) || 1;
    if (count <= 1) subscribers.delete(subject);
    else subscribers.set(subject, count - 1);
  });
  const poll = async () => {
    try {
      const rows = await db.all(
        'SELECT sequence, event_type, data FROM repository_events WHERE repository_id = ? AND sequence > ? ORDER BY sequence LIMIT 100',
        key, cursor,
      );
      for (const row of rows) {
        if (closed) return;
        cursor = String(row.sequence);
        if (req.repository.role === 'viewer' && !['repository_synced', 'summary', 'job_status'].includes(row.event_type)) continue;
        if (req.repository.role === 'viewer' && row.event_type === 'job_status' && !['sync', 'summary'].includes(JSON.parse(row.data).kind)) continue;
        if (!res.write('id: ' + cursor + '\nevent: ' + row.event_type + '\ndata: ' + row.data + '\n\n')) {
          res.end();
          return;
        }
      }
      if (!closed) timer = setTimeout(poll, rows.length === 100 ? 0 : 2000);
    } catch {
      log('error', 'event_stream_failed', { requestId: req.id });
      res.end();
    }
  };
  await poll();
}
