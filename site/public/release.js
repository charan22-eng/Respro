const github = 'https://github.com/charan22-eng/Respro';
const known = new Map([
  ['v1.2.0', {
    title: 'Merge review',
    highlights: [
      'Tell shared files apart from Git conflicts',
      'Discard stale comparisons when a peer branch changes',
      'Explore 100 historical Flask merge replays',
    ],
  }],
  ['v1.1.0', {
    title: 'Multi-model assistant',
    highlights: [
      'Ask Respro with Ollama, OpenAI, Gemini, or Claude',
      'Retrieval-based answers with source references',
      'Update client and server together',
    ],
  }],
  ['v1.0.0', {
    title: 'The first workspace',
    highlights: [
      'Interactive commit history and pull request review',
      'Merge conflict forecasts, delivery metrics, and team tasks',
      'SQLite for local use and PostgreSQL for shared deployments',
    ],
  }],
]);

const tagPattern = /^[a-z0-9][a-z0-9._/-]{0,127}$/i;
const select = selector => document.querySelector(selector);
const choices = select('[data-choices]');
const zip = select('[data-selected-zip]');
const tar = select('[data-selected-tar]');
const releaseNotes = select('[data-selected-notes]');
const highlights = select('[data-highlights]');

function archive(tag, extension) {
  return `${github}/archive/refs/tags/${encodeURIComponent(tag)}.${extension}`;
}

function notes(tag) {
  return `${github}/releases/tag/${encodeURIComponent(tag)}`;
}

function showReleases(latest, history) {
  const releases = new Map([
    ...known,
    ...history
      .filter(item => item && typeof item.tag === 'string' && tagPattern.test(item.tag))
      .map(item => [item.tag, known.get(item.tag) ?? {
        title: typeof item.title === 'string' && item.title.trim() ? item.title : 'Source release',
        highlights: ['See the release notes on GitHub for what changed and how to upgrade.'],
      }]),
  ]);
  if (latest && !releases.has(latest)) {
    releases.set(latest, {
      title: 'Stable release',
      highlights: ['See the release notes on GitHub for what changed and how to upgrade.'],
    });
  }
  const ordered = [...new Set([...(latest ? [latest] : []), ...history.map(item => item?.tag), ...known.keys()])]
    .filter(tag => releases.has(tag));
  const buttons = new Map();

  function choose(tag, announce = false) {
    const release = releases.get(tag);
    if (!release || buttons.get(tag).getAttribute('aria-pressed') === 'true') return;
    for (const [version, button] of buttons) button.setAttribute('aria-pressed', String(tag === version));
    select('[data-selection-label]').textContent = latest
      ? (tag === latest ? 'Latest release' : 'Previous release')
      : 'Selected release';
    select('[data-selection-title]').textContent = 'Respro ' + tag;
    highlights.replaceChildren(...release.highlights.map(line => {
      const li = document.createElement('li');
      li.textContent = line;
      return li;
    }));
    highlights.hidden = false;
    select('[data-zip-label]').textContent = 'Download .zip';
    zip.href = archive(tag, 'zip');
    zip.setAttribute('aria-label', `Download Respro ${tag} as a ZIP`);
    tar.href = archive(tag, 'tar.gz');
    tar.setAttribute('aria-label', `Download Respro ${tag} as a TAR.GZ`);
    tar.hidden = false;
    releaseNotes.href = notes(tag);
    releaseNotes.setAttribute('aria-label', `Read release notes for Respro ${tag}`);
    if (announce) {
      select('[data-selection-status]').textContent = `Showing Respro ${tag}`;
      if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
        select('.release-panel').animate?.([
          { opacity: 0, transform: 'translateX(24px)' },
          { opacity: 1, transform: 'translateX(0)' },
        ], { duration: 500, easing: 'ease' });
      }
    }
  }

  choices.replaceChildren(...ordered.map(tag => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'release-choice';
    button.setAttribute('aria-pressed', 'false');
    const version = document.createElement('strong');
    version.textContent = tag;
    button.append(version);
    if (tag === latest) {
      const badge = document.createElement('span');
      badge.className = 'latest-chip';
      badge.textContent = 'Latest';
      button.append(badge);
    }
    const name = document.createElement('span');
    name.textContent = releases.get(tag).title;
    button.append(name);
    button.addEventListener('click', () => choose(tag, true));
    buttons.set(tag, button);
    return button;
  }));
  choices.hidden = false;
  if (!latest) return;

  choose(latest);
  select('[data-latest-notes]').href = notes(latest);
  select('[data-latest-badge]').textContent = `${latest} · latest release`;
  const minor = latest.match(/^v?\d+\.\d+(?=\.0$)/i)?.[0] ?? latest;
  select('[data-card-tag]').textContent = minor;
  select('[data-card-title]').textContent = releases.get(latest).title;
  select('[data-hero-label]').textContent = 'Download ' + latest;
  select('[data-latest-picker]').addEventListener('click', () => choose(latest));
  select('[data-footer-zip]').href = archive(latest, 'zip');
  select('[data-footer-label]').textContent = `Download ${latest} (.zip)`;
}

async function loadReleases() {
  try {
    const response = await fetch('/api/latest', { signal: AbortSignal.timeout(6500) });
    if (response.ok) {
      const { tag, releases } = await response.json();
      if (typeof tag === 'string' && tagPattern.test(tag)) {
        showReleases(tag, Array.isArray(releases) ? releases : []);
        return;
      }
    }
  } catch {
    // GitHub's latest release page is still available through the HTML links.
  }
  showReleases(null, []);
}

const copy = select('[data-copy]');
if (navigator.clipboard?.writeText) {
  copy.hidden = false;
  const status = select('[data-copy-status]');
  let resetTimer;
  copy.addEventListener('click', async () => {
    const first = select('[data-first-command]').textContent.trim();
    const second = select('[data-second-command]').textContent.trim();
    clearTimeout(resetTimer);
    try {
      await navigator.clipboard.writeText(`# Run in the project folder\n${first}\n\n# Run in a second terminal\n${second}\n`);
      copy.textContent = 'Copied';
      status.textContent = 'Install commands copied.';
    } catch {
      copy.textContent = 'Copy failed';
      status.textContent = 'Could not access the clipboard. Select and copy the commands from the terminal.';
    }
    resetTimer = setTimeout(() => { copy.textContent = 'Copy commands'; }, 2400);
  });
}

loadReleases();
