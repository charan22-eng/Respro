import { useState, useMemo } from 'react';
import PropTypes from 'prop-types';

/**
 * CommitList Component
 * Displays a searchable, filterable list of recent commits
 * with an "Analyze" button per commit to trigger deep analysis.
 */
function CommitList({ commits, owner, repo, onAnalyze }) {
  const [search, setSearch] = useState('');
  const [selectedAuthor, setSelectedAuthor] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [expandedSha, setExpandedSha] = useState(null);
  const revisionBase = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commit/`;

  const authors = useMemo(() => [...new Set(commits?.map(commit => commit.author).filter(Boolean))].sort(), [commits]);
  const branches = useMemo(() => [...new Set(commits?.map(commit => commit.branch).filter(Boolean))].sort(), [commits]);
  const author = authors.includes(selectedAuthor) ? selectedAuthor : '';
  const branch = branches.includes(selectedBranch) ? selectedBranch : '';
  const filtered = useMemo(() => {
    if (!commits || commits.length === 0) return [];
    const q = search.toLowerCase().trim();
    return commits.filter(commit => {
      if (author && commit.author !== author) return false;
      if (branch && commit.branch !== branch) return false;
      return !q || [commit.message, commit.author, commit.branch].some(value => value?.toLowerCase().includes(q))
        || commit.sha?.toLowerCase().startsWith(q);
    });
  }, [commits, search, author, branch]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now - d;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  if (!commits || commits.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">
          <svg className="w-8 h-8 text-surface-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
        <p className="text-surface-500 text-sm">No commits found</p>
        <p className="text-surface-400 text-xs mt-1">Commits will appear here after fetching repository data</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={search} onChange={event => setSearch(event.target.value)}
          placeholder="Search commits" aria-label="Search commits by message, author, SHA, or branch"
          className="input-primary min-w-[min(100%,12rem)] flex-[1_1_100%] sm:flex-[2_1_11rem]" />
        {authors.length > 1 && <select className="input-primary min-w-0 max-w-full flex-[1_1_6rem] sm:max-w-44" aria-label="Filter by author"
          value={author} onChange={event => setSelectedAuthor(event.target.value)}>
          <option value="">All authors</option>
          {authors.map(name => <option key={name}>{name}</option>)}
        </select>}
        {branches.length > 1 && <select className="input-primary min-w-0 max-w-full flex-[1_1_6rem] sm:max-w-44" aria-label="Filter by branch"
          value={branch} onChange={event => setSelectedBranch(event.target.value)}>
          <option value="">All branches</option>
          {branches.map(name => <option key={name}>{name}</option>)}
        </select>}
      </div>
      {(search || author || branch) && (
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="min-w-0 break-words text-xs text-surface-600">
            {filtered.length} of {commits.length} commits match{search && ' “' + search + '”'}
          </p>
          <button type="button" className="btn-ghost text-xs text-brand-800" onClick={() => {
            setSearch('');
            setSelectedAuthor('');
            setSelectedBranch('');
          }}>Clear filters</button>
        </div>
      )}
      <div className="divide-y divide-surface-200 border-y border-surface-200">
        {filtered.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-surface-400">
            No commits match your search
          </div>
        )}

        {filtered.map((commit) => {
          const isExpanded = expandedSha === commit.sha;
          const shortSha = (commit.sha || '').substring(0, 7);

          return (
            <div
              key={commit.sha}
              className="group hover:bg-surface-100 transition-colors duration-150"
            >
              <div className="flex items-start gap-2 px-1 py-3 sm:gap-3 sm:px-2">
                {/* Avatar */}
                <div className="flex-shrink-0 mt-0.5">
                  {commit.authorAvatar ? (
                    <img
                      src={commit.authorAvatar}
                      alt={commit.author}
                      className="avatar w-8 h-8"
                    />
                  ) : (
                    <div className="avatar w-8 h-8 bg-brand-100 text-brand-700 flex items-center justify-center text-xs font-semibold">
                      {(commit.author || '?')[0].toUpperCase()}
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-col items-start gap-1 sm:flex-row sm:justify-between sm:gap-3">
                    <div className="w-full min-w-0 flex-1 sm:w-auto">
                      {/* Message */}
                      <button
                        type="button"
                        onClick={() => setExpandedSha(isExpanded ? null : commit.sha)}
                        aria-expanded={isExpanded}
                        className="block w-full break-words text-left text-sm font-medium text-surface-900 transition-colors hover:text-brand-600"
                      >
                        {commit.message || 'No commit message'}
                      </button>

                      {/* Meta line */}
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <code className="text-xs font-mono text-brand-600 bg-brand-50 px-1.5 py-0.5 rounded">
                          {shortSha}
                        </code>
                          <span className="min-w-0 break-words text-xs text-surface-500">
                          {commit.author || 'Unknown'}
                        </span>
                        {commit.date && (
                          <span className="text-xs text-surface-400">
                            {formatDate(commit.date)}
                          </span>
                        )}
                        {commit.branch && (
                          <span className="chip min-w-0 break-all text-xs">
                            {commit.branch}
                          </span>
                        )}
                      </div>
                    </div>

                    {onAnalyze ? (
                      <button type="button" onClick={() => onAnalyze(commit.sha)}
                        className="btn-ghost min-h-9 shrink-0 px-2 py-1.5 text-xs text-brand-700" title={`Analyze commit ${shortSha}`}>
                        <svg aria-hidden="true" className="mr-1 h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                        </svg>
                        Analyze
                      </button>
                    ) : (
                      <a href={revisionBase + encodeURIComponent(commit.sha)} target="_blank" rel="noreferrer"
                        className="btn-ghost min-h-9 shrink-0 px-2 py-1.5 text-xs text-brand-700" aria-label={`View commit ${shortSha} on GitHub`}>
                        View on GitHub
                      </a>
                    )}
                  </div>

                  {/* Expanded details */}
                  {isExpanded && (
                    <div className="mt-3 rounded-lg bg-surface-paper p-3 text-sm">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-surface-500 w-14">SHA</span>
                          <code className="min-w-0 break-all font-mono text-xs text-surface-700">{commit.sha}</code>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-surface-500 w-14">Author</span>
                          <span className="text-xs text-surface-700">{commit.author || 'Unknown'}</span>
                        </div>
                        {commit.branch && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-surface-500 w-14">Branch</span>
                            <span className="min-w-0 break-all text-xs text-surface-700">{commit.branch}</span>
                          </div>
                        )}
                        {commit.date && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-surface-500 w-14">Date</span>
                            <span className="text-xs text-surface-700">
                              {new Date(commit.date).toLocaleString()}
                            </span>
                          </div>
                        )}
                        <div className="pt-2">
                          <span className="text-xs font-medium text-surface-500 block mb-1">Message</span>
                          <p className="whitespace-pre-wrap break-words text-xs text-surface-700">{commit.message}</p>
                        </div>
                      </div>
                      {onAnalyze && <div className="mt-3 pt-2 border-t border-surface-200">
                        <button
                          onClick={() => onAnalyze(commit.sha)}
                          className="btn-brand text-xs px-4 py-1.5"
                        >
                          <svg className="w-3.5 h-3.5 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                              d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                          </svg>
                          Analyze this commit
                        </button>
                      </div>}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

CommitList.propTypes = {
  commits: PropTypes.arrayOf(
    PropTypes.shape({
      sha: PropTypes.string.isRequired,
      author: PropTypes.string,
      authorAvatar: PropTypes.string,
      date: PropTypes.string,
      message: PropTypes.string,
      branch: PropTypes.string,
    })
  ),
  owner: PropTypes.string,
  repo: PropTypes.string,
  onAnalyze: PropTypes.func,
};

export default CommitList;
