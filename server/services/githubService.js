import { githubData, githubRepoPath, githubRequest } from './githubClient.js';

export async function fetchPages(endpoint, token, { maxPages = 2, signal } = {}) {
  const items = [];
  let more = true;
  for (let page = 1; page <= maxPages && more; page++) {
    const query = (endpoint.includes('?') ? '&' : '?') + 'per_page=100&page=' + page;
    const { data, headers } = await githubRequest(endpoint + query, { token, signal });
    if (!Array.isArray(data)) break;
    items.push(...data);
    more = Boolean(headers.get('link')?.includes('rel="next"'));
  }
  return { items, partial: more };
}

const loginOf = user => user?.login || 'unknown';

export function normalizePull(pr) {
  return {
    number: pr.number, title: pr.title, author: loginOf(pr.user), authorAvatar: pr.user?.avatar_url,
    state: pr.state, createdAt: pr.created_at, updatedAt: pr.updated_at, mergedAt: pr.merged_at, closedAt: pr.closed_at,
    branch: pr.head?.ref, baseBranch: pr.base?.ref, headSha: pr.head?.sha, baseSha: pr.base?.sha,
    isDraft: Boolean(pr.draft), mergeable: pr.mergeable, reviewRequests: (pr.requested_reviewers || []).map(loginOf),
  };
}

function normalizeCommit(commit, branch) {
  return {
    sha: commit.sha, author: commit.author?.login || commit.commit.author?.name || 'unknown',
    authorAvatar: commit.author?.avatar_url || null, date: commit.commit.committer?.date || commit.commit.author?.date,
    message: (commit.commit.message || '').split('\n')[0], branch,
  };
}

function withActivity(rawContributors, commits, now) {
  const days = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [
    new Date(now - (6 - index) * 86400000).toISOString().slice(0, 10), 0,
  ]));
  const people = new Map(rawContributors.filter(person => person.login).map(person => [person.login, {
    login: person.login, avatarUrl: person.avatar_url, totalCommits: person.contributions, commitsByDay: { ...days },
  }]));
  for (const commit of commits) {
    const day = commit.date?.slice(0, 10);
    if (!Object.hasOwn(days, day)) continue;
    if (!people.has(commit.author)) people.set(commit.author, { login: commit.author, avatarUrl: commit.authorAvatar, totalCommits: null, commitsByDay: { ...days } });
    people.get(commit.author).commitsByDay[day]++;
  }
  return [...people.values()];
}

export async function fetchRepoData(repository, previous, signal) {
  const path = githubRepoPath(repository.owner, repository.name);
  const token = repository.token;
  const meta = await githubData(path, { token, signal });
  const branch = meta.default_branch || 'main';
  const now = Date.now();
  const storedAt = Date.parse(previous?.repoData?.commitCursor) || 0;
  const initial = storedAt < now - 86400000 * 60 || previous?.repoData?.meta.defaultBranch !== branch;
  const since = new Date(initial ? now - 86400000 * 90 : Math.max(0, storedAt - 30 * 60 * 1000)).toISOString();
  const commitsPath = path + '/commits?' + new URLSearchParams({ sha: branch, since });
  const [commitResult, prResult, issueResult, branchResult, contributorsResult] = await Promise.allSettled([
    fetchPages(commitsPath, token, { maxPages: 4, signal }).catch(error => {
      if (error.status === 409) return { items: [], partial: false };
      throw error;
    }),
    fetchPages(path + '/pulls?state=open&sort=updated', token, { signal }),
    fetchPages(path + '/issues?state=open', token, { signal }),
    fetchPages(path + '/branches', token, { signal }),
    fetchPages(path + '/contributors', token, { maxPages: 1, signal }),
  ]);
  if (signal?.aborted) throw signal.reason;
  const coverage = {};
  const errors = {};
  function section(result, key, transform) {
    coverage[key] = result.status === 'fulfilled' ? (result.value.partial ? 'partial' : 'current') : 'unavailable';
    if (result.status === 'rejected') {
      errors[key] = result.reason.code || 'GITHUB_UNAVAILABLE';
      return previous?.repoData?.[key] || [];
    }
    return transform(result.value.items);
  }
  const recent = section(commitResult, 'commits', list => list.map(commit => normalizeCommit(commit, branch)));
  const commitMap = new Map();
  const retention = now - 90 * 86400000;
  for (const commit of [...recent, ...(initial ? [] : previous?.repoData?.commits || [])]) {
    if (Date.parse(commit.date) >= retention && !commitMap.has(commit.sha)) commitMap.set(commit.sha, commit);
  }
  const commits = [...commitMap.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 1500);
  if (commitMap.size > 1500 || (!initial && previous?.repoData?.coverage?.commits === 'partial' && coverage.commits === 'current')) coverage.commits = 'partial';
  const pullRequests = section(prResult, 'pullRequests', list => list.map(normalizePull));
  const issues = section(issueResult, 'issues', list => list.filter(issue => !issue.pull_request).map(issue => ({
    number: issue.number, title: issue.title, state: issue.state, labels: issue.labels.map(label => ({ name: label.name, color: label.color })),
    assignees: (issue.assignees || []).map(user => ({ login: user.login, avatarUrl: user.avatar_url })),
    createdAt: issue.created_at, updatedAt: issue.updated_at, author: loginOf(issue.user),
  })));
  const branches = section(branchResult, 'branches', list => list.map(item => {
    const commit = commitMap.get(item.commit?.sha);
    const age = commit ? Math.floor((now - Date.parse(commit.date)) / 86400000) : null;
    const hasOpenPR = pullRequests.some(pr => pr.branch === item.name);
    return {
      name: item.name, lastCommitDate: commit?.date, lastCommitAuthor: commit?.author,
      daysSinceLastCommit: age, hasOpenPR, isStale: item.name !== branch && age !== null && age >= 30 && !hasOpenPR,
    };
  }));
  const people = section(contributorsResult, 'contributors', list => withActivity(list, commits, now));
  const blockers = pullRequests.filter(pr => !pr.isDraft && now - Date.parse(pr.updatedAt) >= 7 * 86400000).slice(0, 6).map(pr => ({
    type: 'inactive_pull_request', severity: 'medium', title: '#' + pr.number + ' ' + pr.title,
    description: 'No recorded PR update in the past week.',
    suggestedAction: 'Check for a review owner or a blocker.',
  }));
  return {
    meta: {
      id: String(meta.id), name: repository.name, fullName: repository.owner + '/' + repository.name,
      owner: repository.owner, description: meta.description, defaultBranch: branch, private: repository.private,
      language: meta.language, stars: meta.stargazers_count, forks: meta.forks_count, openIssues: meta.open_issues_count, htmlUrl: repository.url,
    },
    commits, branches, pullRequests, issues, contributors: people, blockers, coverage, errors,
    fetchedAt: new Date(now).toISOString(),
    commitCursor: commitResult.status === 'fulfilled' ? new Date(now).toISOString() : previous?.repoData?.commitCursor,
    historyDays: 90, historyScope: 'default_branch',
  };
}
