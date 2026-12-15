const repository = 'https://github.com/charan22-eng/Respro';
const tagPath = '/charan22-eng/Respro/releases/tag/';

module.exports = async function latestRelease(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    return response.status(405).end();
  }

  try {
    const upstream = await fetch(repository + '/releases/latest', {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(3000),
    });
    const location = upstream.headers.get('location');
    if (upstream.status < 300 || upstream.status >= 400 || !location) {
      throw new Error('GitHub latest release did not redirect');
    }
    const release = new URL(location, repository);
    if (release.origin !== 'https://github.com' || !release.pathname.toLowerCase().startsWith(tagPath.toLowerCase())) {
      throw new Error('GitHub returned an unexpected release URL');
    }
    const tag = decodeURIComponent(release.pathname.slice(tagPath.length));
    if (!/^[a-z0-9][a-z0-9._/-]{0,127}$/i.test(tag)) {
      throw new Error('GitHub returned an unsupported release tag');
    }
    response.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=30');
    return response.status(200).json({ tag });
  } catch {
    response.setHeader('Cache-Control', 'no-store');
    return response.status(503).json({ error: 'GitHub release details are temporarily unavailable.' });
  }
};
