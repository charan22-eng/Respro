
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import authRoutes from './routes/auth.js';
import boardRoutes from './routes/board.js';
import collisionRoutes from './routes/collision.js';
import healthRoutes from './routes/health.js';
import playbookRoutes from './routes/playbook.js';
import pulseRoutes from './routes/pulse.js';
import teamRoutes from './routes/team.js';
import webhookRoutes from './routes/webhook.js';
import { closeDb, getDb } from './services/db.js';
import { asyncRoute, HttpError, log } from './services/http.js';
import { budget } from './services/limits.js';
import { checkCsrf, sessionMiddleware } from './services/sessionService.js';
import { startWorker } from './worker.js';

const dist = fileURLToPath(new URL('../client/dist/', import.meta.url));
const counters = new Map();
const durations = new Map();

function monitor(req, res, next) {
  req.id = randomUUID();
  const started = performance.now();
  res.setHeader('X-Request-ID', req.id);
  res.on('finish', () => {
    if (!req.path.startsWith('/api')) return;
    const code = res.statusCode;
    const elapsed = performance.now() - started;
    const method = ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'].includes(req.method) ? req.method : 'OTHER';
    const series = 'method="' + method + '",status="' + code + '"';
    counters.set(series, (counters.get(series) || 0) + 1);
    const duration = durations.get(method) || { count: 0, sum: 0, buckets: [0, 0, 0, 0, 0] };
    duration.count++;
    duration.sum += elapsed / 1000;
    for (const [index, bound] of [0.05, 0.25, 1, 5, 15].entries()) if (elapsed <= bound * 1000) duration.buckets[index]++;
    durations.set(method, duration);
    if (code >= 400 || !req.path.startsWith('/api/health')) {
      const route = typeof req.route?.path === 'string' ? req.route.path : undefined;
      log(code >= 500 ? 'error' : 'info', 'http_request', { requestId: req.id, method, route, status: code, durationMs: Math.round(elapsed) });
    }
  });
  next();
}

async function ready(_req, res) {
  try {
    const db = await getDb();
    await db.get('SELECT 1 AS healthy');
    const worker = await db.get('SELECT id FROM worker_heartbeats WHERE updated_at > ? LIMIT 1', Date.now() - 60000);
    res.status(worker ? 200 : 503).json({ status: worker ? 'ready' : 'worker_unavailable' });
  } catch {
    res.status(503).json({ status: 'database_unavailable' });
  }
}

async function metrics(req, res) {
  const expected = Buffer.from('Bearer ' + config.metricsToken);
  const supplied = Buffer.from(req.get('authorization') || '');
  if (!config.metricsToken || supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) return res.sendStatus(404);
  const db = await getDb();
  const jobs = await db.all('SELECT kind, status, COUNT(*) AS count FROM jobs GROUP BY kind, status');
  const pending = await db.get("SELECT MIN(available_at) AS oldest FROM jobs WHERE status IN ('queued', 'retry') AND available_at <= ?", Date.now());
  const lines = [
    '# TYPE respro_http_requests_total counter',
    ...[...counters].map(([series, value]) => 'respro_http_requests_total{' + series + '} ' + value),
    '# TYPE respro_http_request_duration_seconds histogram',
  ];
  for (const [method, data] of durations) {
    for (const [index, bound] of [0.05, 0.25, 1, 5, 15, '+Inf'].entries()) {
      lines.push('respro_http_request_duration_seconds_bucket{method="' + method + '",le="' + bound + '"} ' + (data.buckets[index] ?? data.count));
    }
    lines.push('respro_http_request_duration_seconds_sum{method="' + method + '"} ' + data.sum);
    lines.push('respro_http_request_duration_seconds_count{method="' + method + '"} ' + data.count);
  }
  lines.push('# TYPE respro_jobs gauge');
  lines.push(...jobs.map(row => 'respro_jobs{kind="' + row.kind + '",status="' + row.status + '"} ' + row.count));
  lines.push('# TYPE respro_oldest_runnable_job_age_seconds gauge');
  lines.push('respro_oldest_runnable_job_age_seconds ' + (pending.oldest ? Math.floor((Date.now() - Number(pending.oldest)) / 1000) : 0));
  res.type('text/plain').send(lines.join('\n') + '\n');
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  if (config.trustProxy) app.set('trust proxy', 1);
  app.use(monitor);
  app.use((_req, res, next) => {
    res.set({
      'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (config.production) {
      res.set({
        'Strict-Transport-Security': 'max-age=31536000',
        'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://avatars.githubusercontent.com https://github.com; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://github.com",
      });
    }
    next();
  });
  if (!config.production) app.use(cors({ origin: config.clientUrl, credentials: true }));
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  app.get(['/api/health', '/api/health/live'], (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/health/ready', asyncRoute(ready));
  app.get('/api/metrics', asyncRoute(metrics));
  app.use('/api', webhookRoutes);
  app.use('/api', express.json({ limit: '64kb' }), sessionMiddleware, checkCsrf);
  app.use('/api', budget('api', 180), authRoutes, pulseRoutes, playbookRoutes, collisionRoutes, healthRoutes, teamRoutes);
  app.use('/api/board', boardRoutes);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'This endpoint does not exist.')));

  if (config.production) {
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(dist, { index: false }));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html'), { cacheControl: false, headers: { 'Cache-Control': 'no-cache' } }));
  }

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const safe = error instanceof HttpError;
    const bodyError = ['entity.parse.failed', 'entity.too.large', 'encoding.unsupported'].includes(error.type);
    const status = safe ? error.status : bodyError || error.status === 404 ? error.status : 500;
    const code = safe ? error.code : bodyError ? 'INVALID_REQUEST_BODY' : status === 404 ? 'NOT_FOUND' : 'INTERNAL_ERROR';
    if (status >= 500) log('error', 'request_failed', { requestId: req.id, code, dependencyCode: error.code, errorName: error.name });
    if (safe && error.retryAfter) res.setHeader('Retry-After', String(Math.ceil(error.retryAfter)));
    res.status(status).json({
      error: safe ? error.message : bodyError ? 'The request body is malformed or too large.' : status === 404 ? 'This resource does not exist.' : 'The server could not finish this request.',
      code, requestId: req.id,
    });
  });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await getDb();
  if (config.production) await Promise.all([access(path.join(dist, 'index.html')), access(path.join(dist, '.vite', 'manifest.json'))]);
  const server = createApp().listen(config.port);
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  server.on('listening', () => log('info', 'api_started', { port: config.port }));
  server.on('error', error => {
    log('error', 'api_listen_failed', { code: error.code });
    process.exitCode = 1;
  });
  const stopWorker = config.inlineWorker ? startWorker() : null;
  const shutdown = async () => {
    const forced = setTimeout(() => server.closeAllConnections(), 5000);
    forced.unref();
    await Promise.all([new Promise(resolve => server.close(resolve)), stopWorker?.()]);
    clearTimeout(forced);
    await closeDb();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
