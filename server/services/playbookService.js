import { getDb } from './db.js';
import { storedKey } from './repositoryIdentity.js';

export async function getProjectPlaybook(_owner, _repo, db) {
  db ??= await getDb();
  const row = await db.get('SELECT data FROM projects WHERE id = ?', storedKey());
  return row ? JSON.parse(row.data) : null;
}

async function writeProjectPlaybook(playbook, db) {
  await db.run(
    'INSERT INTO projects (id, data) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data=excluded.data',
    storedKey(), JSON.stringify(playbook),
  );
}

function emptyProject(owner, repo) {
  return { repoFullName: owner + '/' + repo, commits: [], totalCommitsTracked: 0, projectSummary: '', techAreas: [], lastUpdated: null };
}

export async function addPlaybookCommits(owner, repo, entries, db) {
  const persist = async tx => {
    const project = await getProjectPlaybook(owner, repo, tx) || emptyProject(owner, repo);
    const byId = new Map(project.commits.map(commit => [commit.commitId, commit]));
    for (const entry of entries) {
      const existing = byId.get(entry.commitId) || {};
      byId.set(entry.commitId, {
        ...existing, ...entry, filesChanged: entry.filesChanged?.length ? entry.filesChanged : existing.filesChanged || [],
      });
    }
    const commits = [...byId.values()].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)).slice(-1500);
    const techAreas = [...new Set(commits.flatMap(commit => commit.filesChanged.map(file => file.split('/')[0])))].slice(0, 10);
    const next = { ...project, commits, techAreas, totalCommitsTracked: commits.length, lastUpdated: new Date().toISOString() };
    await writeProjectPlaybook(next, tx);
    return next;
  };
  return db ? persist(db) : (await getDb()).transaction(persist);
}

export async function getAllContributorPlaybooks(owner, repo) {
  const project = await getProjectPlaybook(owner, repo);
  const records = Object.create(null);
  for (const commit of project?.commits || []) {
    const author = commit.author || 'unknown';
    records[author] ??= { login: author, commits: [], totalCommits: 0, primaryAreas: [] };
    records[author].commits.push(commit);
    records[author].totalCommits++;
  }
  for (const record of Object.values(records)) {
    record.primaryAreas = [...new Set(record.commits.flatMap(commit => commit.filesChanged.map(file => file.split('/')[0])))].slice(0, 4);
  }
  return records;
}

export async function buildContextFromPlaybook(owner, repo) {
  const project = await getProjectPlaybook(owner, repo);
  if (!project) return null;
  return { ...project, commits: project.commits.slice(-12) };
}

export async function saveCommitAnalysis(repo, sha, analysis, details) {
  await addPlaybookCommits(repo.owner, repo.name, [{
    commitId: sha, shortId: sha.slice(0, 7), author: details.author || analysis.commitMeta?.author || 'unknown',
    timestamp: details.timestamp || analysis.commitMeta?.date || new Date().toISOString(),
    branch: details.branch || repo.defaultBranch, eventType: 'commit', message: details.message || analysis.commitMeta?.message || '',
    filesChanged: details.filesChanged || [],
    before: analysis.before || '', added: analysis.after || analysis.headline || '', impact: analysis.keyInsight || '',
    keywords: analysis.keywords || [], analyzedAt: new Date().toISOString(),
  }]);
}
