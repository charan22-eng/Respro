const repository = 'charan22-eng/Respro';
const github = `https://github.com/${repository}`;

async function showLatestRelease() {
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-cache',
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return;

    const release = await response.json();
    const tag = release.tag_name;
    if (release.draft || release.prerelease || typeof tag !== 'string' || !/^[a-z0-9][a-z0-9._/-]{0,127}$/i.test(tag)) return;

    const encodedTag = encodeURIComponent(tag);
    const releaseUrl = `${github}/releases/tag/${encodedTag}`;
    for (const link of document.querySelectorAll('[data-release]')) link.href = releaseUrl;
    document.querySelector('[data-version]').textContent = `${tag} · latest release`;
    document.querySelector('[data-download]').href = `${github}/archive/refs/tags/${encodedTag}.zip`;
    document.querySelector('[data-download-label]').textContent = 'Download source ZIP';
  } catch {
    // The HTML links to GitHub's latest release while the API is unavailable.
  }
}

showLatestRelease();
