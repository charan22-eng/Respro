const repository = 'charan22-eng/Respro';
const github = `https://github.com/${repository}`;

async function showLatestRelease() {
  try {
    const response = await fetch('/api/latest', {
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) return;

    const { tag } = await response.json();
    if (typeof tag !== 'string' || !/^[a-z0-9][a-z0-9._/-]{0,127}$/i.test(tag)) return;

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
