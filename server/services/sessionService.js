import session from 'express-session';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { getDb } from './db.js';
import { HttpError } from './http.js';

const credentialKey = createHmac('sha256', config.sessionSecret).update('respro github session encryption').digest();

export function sealToken(token) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', credentialKey, iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

export function userToken(req) {
  if (!req.session?.user) return null;
  const credential = req.session.githubCredential;
  if (!credential || (credential.expiresAt && credential.expiresAt <= Date.now())) {
    throw new HttpError(401, 'GITHUB_RECONNECT', 'Sign in with GitHub again to refresh this session.');
  }
  try {
    const bytes = Buffer.from(credential.token, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', credentialKey, bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    throw new HttpError(401, 'GITHUB_RECONNECT', 'Sign in with GitHub again to refresh this session.');
  }
}

export function sameToken(left, right) {
  return typeof left === 'string' && typeof right === 'string' && left.length > 0 &&
    Buffer.byteLength(left) === Buffer.byteLength(right) && timingSafeEqual(Buffer.from(left), Buffer.from(right));
}

class SharedSessionStore extends session.Store {
  get(id, callback) {
    getDb().then(db => db.get('SELECT data FROM sessions WHERE id = ? AND expires_at > ?', id, Date.now()))
      .then(row => row ? JSON.parse(row.data) : null)
      .then(value => callback(null, value), callback);
  }

  set(id, value, callback = () => {}) {
    const expires = value.cookie?.expires ? new Date(value.cookie.expires).getTime() : Date.now() + config.sessionMaxAge;
    getDb().then(db => db.run(
      'INSERT INTO sessions (id, data, expires_at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET data=excluded.data, expires_at=excluded.expires_at',
      id, JSON.stringify(value), expires,
    )).then(() => callback(), callback);
  }

  touch(id, value, callback = () => {}) {
    const expires = value.cookie?.expires ? new Date(value.cookie.expires).getTime() : Date.now() + config.sessionMaxAge;
    getDb().then(db => db.run('UPDATE sessions SET expires_at = ? WHERE id = ?', expires, id)).then(() => callback(), callback);
  }

  destroy(id, callback = () => {}) {
    getDb().then(db => db.run('DELETE FROM sessions WHERE id = ?', id)).then(() => callback(), callback);
  }
}

export const sessionMiddleware = session({
  name: 'respro.sid',
  store: new SharedSessionStore(),
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: config.production, sameSite: 'lax', maxAge: config.sessionMaxAge },
});

export function checkCsrf(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const requestOrigin = req.get('origin');
  if (requestOrigin && requestOrigin !== config.clientUrl && requestOrigin !== config.publicUrl) {
    return next(new HttpError(403, 'ORIGIN_DENIED', 'This request did not come from the application.'));
  }
  if (req.session?.user && !sameToken(req.session.csrfToken, req.get('x-csrf-token'))) {
    return next(new HttpError(403, 'CSRF_REQUIRED', 'Refresh the page before trying this action again.'));
  }
  next();
}
