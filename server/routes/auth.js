import express from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { githubRequest } from '../services/githubClient.js';
import { asyncRoute, HttpError } from '../services/http.js';
import { budget } from '../services/limits.js';
import { sameToken, sealToken, userToken } from '../services/sessionService.js';

const router = express.Router();
const callbackUrl = config.publicUrl + '/api/auth/github/callback';
const views = new Set(['overview', 'insights', 'activity', 'collaboration', 'tasks', 'team']);

function returnPath(value) {
  if (typeof value !== 'string' || value.length > 300) return '/';
  let url;
  try {
    url = new URL(value, config.clientUrl);
  } catch {
    return '/';
  }
  if (url.origin !== config.clientUrl || url.pathname !== '/') return '/';
  const next = new URL('/', config.clientUrl);
  const repo = url.searchParams.get('repo');
  const view = url.searchParams.get('view');
  if (repo && /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9._-]{1,100}$/i.test(repo)) next.searchParams.set('repo', repo);
  if (views.has(view)) next.searchParams.set('view', view);
  return next.pathname + next.search;
}

function sessionAction(req, action) {
  return new Promise((resolve, reject) => req.session[action](error => error ? reject(error) : resolve()));
}

router.get('/auth/github', budget('login', 12), (req, res) => {
  if (!config.githubClientId || !config.githubClientSecret) {
    throw new HttpError(503, 'GITHUB_LOGIN_UNCONFIGURED', 'GitHub sign-in is not configured.');
  }
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  req.session.oauth = { state, verifier, expiresAt: Date.now() + 10 * 60 * 1000, returnTo: returnPath(req.query.return_to) };
  const params = new URLSearchParams({
    client_id: config.githubClientId,
    redirect_uri: callbackUrl,
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  res.redirect('https://github.com/login/oauth/authorize?' + params);
});

router.get('/auth/github/callback', budget('login-callback', 12), asyncRoute(async (req, res) => {
  const { code, state } = req.query;
  const oauth = req.session.oauth;
  delete req.session.oauth;
  if (typeof code !== 'string' || !oauth || oauth.expiresAt < Date.now() || !sameToken(state, oauth.state)) {
    return res.redirect(config.clientUrl + '/?auth_error=session_expired');
  }
  await sessionAction(req, 'save');
  try {
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: config.githubClientId,
        client_secret: config.githubClientSecret,
        code, redirect_uri: callbackUrl, code_verifier: oauth.verifier,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const grant = await response.json();
    if (!response.ok || typeof grant.access_token !== 'string') throw new Error('GitHub did not accept the exchange');
    const { data: account } = await githubRequest('/user', { token: grant.access_token });
    if (!account.id || !account.login) throw new Error('GitHub account response is incomplete');
    await sessionAction(req, 'regenerate');
    req.session.user = { id: String(account.id), login: account.login, name: account.name, avatar_url: account.avatar_url };
    req.session.csrfToken = randomBytes(32).toString('base64url');
    req.session.githubCredential = {
      token: sealToken(grant.access_token),
      expiresAt: Math.min(Date.now() + config.sessionMaxAge, Date.now() + (grant.expires_in || config.sessionMaxAge / 1000) * 1000),
    };
    await sessionAction(req, 'save');
    res.redirect(config.clientUrl + (oauth.returnTo || '/'));
  } catch {
    res.redirect(config.clientUrl + '/?auth_error=github_exchange');
  }
}));

router.get('/auth/user', (req, res) => {
  const user = req.session.user || null;
  const installUrl = config.appSlug ? 'https://github.com/apps/' + encodeURIComponent(config.appSlug) + '/installations/new' : null;
  res.json({
    authenticated: Boolean(user),
    user,
    csrfToken: user ? req.session.csrfToken : null,
    installUrl,
    githubAppConfigured: config.appEnabled,
  });
});

router.get('/auth/repos', budget('list-repos', 20), asyncRoute(async (req, res) => {
  const token = userToken(req);
  if (!token) throw new HttpError(401, 'SIGN_IN_REQUIRED', 'Sign in with GitHub to list your repositories.');
  const page = Number(req.query.page || 1);
  if (!Number.isInteger(page) || page < 1 || page > 100) throw new HttpError(400, 'INVALID_PAGE', 'Choose a repository page from 1 to 100.');
  const { data, headers } = await githubRequest('/user/repos?sort=updated&per_page=50&page=' + page, { token });
  res.json({
    repositories: data.map(repo => ({
      id: String(repo.id), owner: repo.owner.login, name: repo.name, fullName: repo.full_name,
      description: repo.description, private: repo.private, language: repo.language, stars: repo.stargazers_count,
    })),
    nextPage: page < 100 && headers.get('link')?.includes('rel="next"') ? page + 1 : null,
  });
}));

router.post('/auth/logout', asyncRoute(async (req, res) => {
  await sessionAction(req, 'destroy');
  res.clearCookie('respro.sid', { httpOnly: true, secure: config.production, sameSite: 'lax' });
  res.json({ success: true });
}));

export default router;
