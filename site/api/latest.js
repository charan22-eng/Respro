const repo = 'charan22-eng/Respro';
const repository = 'https://github.com/' + repo;
const tagPath = '/' + repo + '/releases/tag/';
const tagPattern = /^[a-z0-9][a-z0-9._/-]{0,127}$/i;

async function resolveLatestTag() {
  const response = await fetch(repository + '/releases/latest', {
    method: 'HEAD',
    redirect: 'manual',
    signal: AbortSignal.timeout(3000),
  });
  const location = response.headers.get('location');
  if (response.status < 300 || response.status >= 400 || !location) {
    throw new Error('GitHub latest release did not redirect');
  }
  const release = new URL(location, repository);
  if (release.origin !== 'https://github.com' || !release.pathname.toLowerCase().startsWith(tagPath.toLowerCase())) {
    throw new Error('GitHub returned an unexpected release URL');
  }
  const tag = decodeURIComponent(release.pathname.slice(tagPath.length));
  if (!tagPattern.test(tag)) throw new Error('GitHub returned an unsupported release tag');
  return tag;
}

async function recentStableReleases() {
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, {
      headers: { Accept: 'application/vnd.github+json' },
      redirect: 'error',
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return [];
    const entries = await response.json();
    if (!Array.isArray(entries)) return [];
    return entries
      .filter(item => item && !item.draft && !item.prerelease && typeof item.tag_name === 'string' && tagPattern.test(item.tag_name))
      .slice(0, 6)
      .map(({ tag_name, name }) => ({
        tag: tag_name,
        title: typeof name === 'string' ? name.slice(0, 120) : '',
      }));
  } catch {
    return [];
  }
}

module.exports = async function latestRelease(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    return response.status(405).end();
  }
  try {
    const [tag, releases] = await Promise.all([resolveLatestTag(), recentStableReleases()]);
    response.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=30');
    return response.status(200).json({ tag, releases });
  } catch {
    response.setHeader('Cache-Control', 'no-store');
    return response.status(503).json({ error: 'GitHub release details are temporarily unavailable.' });
  }
};
