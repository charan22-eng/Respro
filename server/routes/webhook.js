
import { createHmac, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { config } from '../config.js';
import { getDb } from '../services/db.js';
import { forgetInstallation } from '../services/githubClient.js';
import { normalizePull } from '../services/githubService.js';
import { asyncRoute, HttpError } from '../services/http.js';
import { enqueue } from '../services/jobQueue.js';
import { registerRepository, repositoryFromDelivery } from '../services/repositoryAccess.js';
import { githubId, parseRepoUrl, repositoryKey } from '../services/repositoryIdentity.js';

const router = express.Router();
const events = new Set(['push', 'pull_request', 'pull_request_review', 'deployment_status', 'installation', 'installation_repositories', 'repository']);

function verify(body, signature) {
  if (!config.webhookSecret) throw new HttpError(503, 'WEBHOOK_UNCONFIGURED', 'GitHub webhook delivery is disabled.');
  if (!Buffer.isBuffer(body) || typeof signature !== 'string' || !/^sha256=[a-f0-9]{64}$/i.test(signature)) {
    throw new HttpError(401, 'WEBHOOK_SIGNATURE', 'The GitHub signature is missing or invalid.');
  }
  const expected = createHmac('sha256', config.webhookSecret).update(body).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'))) {
    throw new HttpError(401, 'WEBHOOK_SIGNATURE', 'The GitHub signature did not match.');
  }
  return expected.toString('hex');
}

async function updateInstallation(tx, event, payload, installation) {
  if (!installation) throw new HttpError(400, 'INSTALLATION_REQUIRED', 'GitHub did not include an installation.');
  const action = payload.action;
  const installationKey = 'installation:' + installation;
  if (event === 'installation' && ['deleted', 'suspend'].includes(action)) {
    await tx.run('INSERT INTO repository_revocations (id) VALUES (?) ON CONFLICT (id) DO NOTHING', installationKey);
    await tx.run('UPDATE repositories SET active = 0 WHERE installation_id = ?', installation);
    return;
  }
  if (event === 'installation' && ['created', 'unsuspend'].includes(action)) {
    await tx.run('DELETE FROM repository_revocations WHERE id = ?', installationKey);
    await tx.run('UPDATE repositories SET active = 1 WHERE installation_id = ? AND id NOT IN (SELECT id FROM repository_revocations)', installation);
  }
  if (event !== 'installation_repositories') return;
  for (const item of (payload.repositories_removed || []).slice(0, 500)) {
    const key = repositoryKey(githubId(item.id), installation);
    await tx.run('INSERT INTO repository_revocations (id) VALUES (?) ON CONFLICT (id) DO NOTHING', key);
    await tx.run('UPDATE repositories SET active = 0 WHERE id = ?', key);
  }
  for (const item of (payload.repositories_added || []).slice(0, 500)) {
    const key = repositoryKey(githubId(item.id), installation);
    await tx.run('DELETE FROM repository_revocations WHERE id = ?', key);
    await tx.run('UPDATE repositories SET active = 1 WHERE id = ? AND NOT EXISTS (SELECT 1 FROM repository_revocations WHERE id = ?)', key, installationKey);
    await registerRepository(repositoryFromDelivery(item, installation), tx);
  }
}

function jobPayload(event, payload) {
  const value = { event, action: payload.action };
  if (event === 'push') {
    return {
      ...value, ref: payload.ref, after: payload.after, deleted: Boolean(payload.deleted),
      author: String(payload.sender?.login || '').slice(0, 80),
      message: String(payload.head_commit?.message || '').split('\n')[0].slice(0, 250),
      timestamp: payload.head_commit?.timestamp,
    };
  }
  if (event === 'pull_request') {
    const pull = payload.pull_request;
    if (!pull?.number) throw new HttpError(400, 'INVALID_WEBHOOK', 'The GitHub delivery is missing a pull request.');
    return { ...value, pull: normalizePull(pull), merged: Boolean(pull.merged) };
  }
  if (event === 'pull_request_review') {
    return {
      ...value, number: payload.pull_request?.number, author: payload.pull_request?.user?.login,
      review: { login: payload.review?.user?.login, type: payload.review?.user?.type, state: payload.review?.state, time: payload.review?.submitted_at },
    };
  }
  if (event === 'deployment_status') {
    return {
      ...value, id: payload.deployment?.id, environment: payload.deployment_status?.environment || payload.deployment?.environment,
      production: payload.deployment?.production_environment === true,
      state: payload.deployment_status?.state, time: payload.deployment_status?.created_at,
    };
  }
  return value;
}

router.post(['/webhook', '/webhook/:owner/:repo'], express.raw({ type: 'application/json', limit: '2mb', inflate: false }), asyncRoute(async (req, res) => {
  const signature = verify(req.body, req.get('x-hub-signature-256'));
  const delivery = req.get('x-github-delivery');
  const event = req.get('x-github-event');
  if (!/^[a-f0-9-]{16,64}$/i.test(delivery || '') || !/^[a-z_]{1,40}$/.test(event || '')) {
    throw new HttpError(400, 'INVALID_WEBHOOK', 'The GitHub delivery headers are invalid.');
  }

  let payload;
  try {
    payload = JSON.parse(req.body.toString('utf8'));
  } catch {
    throw new HttpError(400, 'INVALID_WEBHOOK', 'The GitHub payload is invalid JSON.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new HttpError(400, 'INVALID_WEBHOOK', 'The GitHub payload is invalid.');
  if (!events.has(event)) return res.status(202).json({ status: 'ignored' });

  const installation = payload.installation?.id ? githubId(payload.installation.id) : null;
  const db = await getDb();
  const result = await db.transaction(async tx => {
    const receipt = await tx.run('INSERT INTO webhook_deliveries (id, event_type, received_at) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING', delivery, event, Date.now());
    if (!receipt.changes) return 'duplicate';
    const fingerprint = await tx.run('INSERT INTO webhook_deliveries (id, event_type, received_at) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING',
      'body:' + signature, event, Date.now());
    if (!fingerprint.changes) return 'duplicate';

    if (event.startsWith('installation')) {
      await updateInstallation(tx, event, payload, installation);
      return 'accepted';
    }
    if (!payload.repository?.id || !payload.repository.full_name) throw new HttpError(400, 'INVALID_WEBHOOK', 'The GitHub delivery is missing its repository.');
    const repository = repositoryFromDelivery(payload.repository, installation);
    if (req.params.owner) {
      const route = parseRepoUrl(req.params.owner + '/' + req.params.repo);
      if (route.owner.toLowerCase() !== repository.owner.toLowerCase() || route.repo.toLowerCase() !== repository.name.toLowerCase()) {
        throw new HttpError(400, 'WEBHOOK_REPOSITORY_MISMATCH', 'The GitHub payload belongs to a different repository.');
      }
    }
    if (event === 'repository' && ['deleted', 'transferred'].includes(payload.action)) {
      await tx.run('INSERT INTO repository_revocations (id) VALUES (?) ON CONFLICT (id) DO NOTHING', repository.key);
      await tx.run('UPDATE repositories SET active = 0 WHERE id = ?', repository.key);
    } else if (await registerRepository(repository, tx)) {
      await enqueue(repository.key, 'webhook', delivery, jobPayload(event, payload), { db: tx });
    }
    return 'accepted';
  });
  if (installation && (event.startsWith('installation') || event === 'repository')) forgetInstallation(installation);
  return res.status(result === 'duplicate' ? 200 : 202).json({ status: result });
}));

export default router;
