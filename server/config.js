import dotenv from 'dotenv';
import { createPrivateKey, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

if (process.env.NODE_ENV !== 'test' || process.env.RESPRO_ENV_FILE) {
  dotenv.config({ path: process.env.RESPRO_ENV_FILE || fileURLToPath(new URL('./.env', import.meta.url)) });
}

const env = process.env;
const production = env.NODE_ENV === 'production';
const port = Number(env.PORT || 3002);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');

function origin(value, name) {
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error(name + ' must be an HTTP origin');
  }
  if (production && parsed.protocol !== 'https:') throw new Error(name + ' must use HTTPS in production');
  return parsed.origin;
}

const publicUrl = origin(env.PUBLIC_URL || 'http://localhost:' + port, 'PUBLIC_URL');
const clientUrl = origin(env.CLIENT_URL || (production ? publicUrl : 'http://localhost:5173'), 'CLIENT_URL');
const appId = env.GITHUB_APP_ID?.trim();
const appKey = env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, '\n');
const appSlug = env.GITHUB_APP_SLUG?.trim();
const sessionSecret = env.SESSION_SECRET || randomBytes(32).toString('hex');
const webhookSecret = env.GITHUB_WEBHOOK_SECRET?.trim();
const slackDestinations = JSON.parse(env.SLACK_WEBHOOKS_JSON || '{}');
if (!slackDestinations || typeof slackDestinations !== 'object' || Array.isArray(slackDestinations)) {
  throw new Error('SLACK_WEBHOOKS_JSON must map repository keys to incoming webhook URLs');
}

if (production) {
  const needed = {
    PUBLIC_URL: env.PUBLIC_URL,
    DATABASE_URL: env.DATABASE_URL,
    SESSION_SECRET: env.SESSION_SECRET?.trim().length >= 32,
    GITHUB_WEBHOOK_SECRET: webhookSecret?.length >= 32,
    GITHUB_APP_ID: /^[1-9]\d*$/.test(appId || ''),
    GITHUB_APP_PRIVATE_KEY: appKey,
    GITHUB_APP_SLUG: appSlug,
    GITHUB_CLIENT_ID: env.GITHUB_CLIENT_ID,
    GITHUB_CLIENT_SECRET: env.GITHUB_CLIENT_SECRET,
  };
  const missing = Object.keys(needed).filter(name => !needed[name]);
  if (missing.length) throw new Error('Missing production configuration: ' + missing.join(', '));
  if (publicUrl !== clientUrl) throw new Error('Production serves the frontend and API from the same PUBLIC_URL');
  try {
    const key = createPrivateKey(appKey);
    if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048) throw new Error();
  } catch {
    throw new Error('GITHUB_APP_PRIVATE_KEY must be an RSA private key with at least 2048 bits');
  }
}

export const config = Object.freeze({
  production, port, publicUrl, clientUrl, sessionSecret,
  databaseUrl: env.DATABASE_URL,
  dbPath: env.RESPRO_DB_PATH || 'respro.db',
  trustProxy: production && env.TRUST_PROXY === '1',
  webhookSecret,
  githubClientId: env.GITHUB_CLIENT_ID,
  githubClientSecret: env.GITHUB_CLIENT_SECRET,
  appId, appKey, appSlug,
  appEnabled: Boolean(appId && appKey),
  inlineWorker: env.INLINE_WORKER === '1' || (!production && env.INLINE_WORKER !== '0'),
  sessionMaxAge: 8 * 60 * 60 * 1000,
  metricsToken: env.METRICS_TOKEN,
  slackDestinations: Object.freeze(slackDestinations),
  dataDir: env.RESPRO_DATA_DIR || '.repos',
});
