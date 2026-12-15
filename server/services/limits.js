import { createHash } from 'node:crypto';
import { getDb } from './db.js';
import { asyncRoute, HttpError } from './http.js';

export function budget(name, maximum, seconds = 60) {
  return asyncRoute(async (req, _res, next) => {
    const subject = req.session?.user?.id || req.ip;
    const now = Date.now();
    const window = seconds * 1000;
    const end = now - (now % window) + window;
    const key = createHash('sha256').update(name + ':' + subject + ':' + end).digest('hex');
    const db = await getDb();
    const bucket = await db.get(
      'INSERT INTO rate_buckets (id, count, expires_at) VALUES (?, 1, ?) ON CONFLICT (id) DO UPDATE SET count=rate_buckets.count + 1 RETURNING count',
      key, end,
    );
    if (Number(bucket.count) > maximum) throw new HttpError(429, 'REQUEST_LIMIT', 'Too many requests. Try again shortly.', { retryAfter: Math.ceil((end - now) / 1000) });
    next();
  });
}
