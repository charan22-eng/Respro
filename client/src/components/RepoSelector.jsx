import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { getAuthRepos } from '../utils/api';

/**
 * RepoSelector Component
 * Searchable dropdown of the authenticated user's repositories
 */
function RepoSelector({ onSubmit, isLoading, onSwitchToManual }) {
  const [repos, setRepos] = useState([]);
  const [search, setSearch] = useState('');
  const [loadingRepos, setLoadingRepos] = useState(true);
  const [error, setError] = useState(null);
  const [nextPage, setNextPage] = useState(null);

  useEffect(() => {
    let active = true;
    async function fetchRepos() {
      try {
        const data = await getAuthRepos();
        if (active) {
          setRepos(data.repositories);
          setNextPage(data.nextPage);
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoadingRepos(false);
      }
    }
    fetchRepos();
    return () => { active = false; };
  }, []);

  const filtered = search
    ? repos.filter(r => r.fullName.toLowerCase().includes(search.toLowerCase()))
    : repos;

  const loadMore = async () => {
    setLoadingRepos(true);
    setError(null);
    try {
      const data = await getAuthRepos(nextPage);
      setRepos(previous => [...new Map([...previous, ...data.repositories].map(item => [item.id, item])).values()]);
      setNextPage(data.nextPage);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingRepos(false);
    }
  };

  const langColors = {
    JavaScript: 'bg-warning-400',
    TypeScript: 'bg-brand-500',
    Python: 'bg-success-500',
    Java: 'bg-danger-500',
    Go: 'bg-info-500',
    Rust: 'bg-warning-500',
    C: 'bg-surface-500',
    'C++': 'bg-danger-500',
    Ruby: 'bg-danger-600',
    PHP: 'bg-plum-400',
  };

  return (
    <div className="w-full max-w-xl">
      {/* Search input */}
      <div className="relative mb-3">
        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400" fill="none"
             stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search your repositories..."
          className="input-primary pl-10"
          aria-label="Search your repositories"
          autoComplete="off"
        />
      </div>

      {/* Repo list */}
      <div className="max-h-60 overflow-y-auto rounded-xl border border-surface-200" aria-busy={loadingRepos}>
        {loadingRepos && (
          <div role="status" className="px-4 py-8 text-center text-surface-500 text-sm">
            Loading your repositories...
          </div>
        )}

        {error && (
          <div role="alert" className="px-4 py-4 text-center text-danger-700 text-sm">
            {error}
          </div>
        )}

        {!loadingRepos && !error && filtered.length === 0 && (
          <div className="px-4 py-6 text-center text-surface-400 text-sm">
            {search ? 'No repos match your search' : 'No repositories found'}
          </div>
        )}

        {filtered.map((repo) => (
          <button
            key={repo.fullName}
            onClick={() => onSubmit(repo.fullName)}
            disabled={isLoading}
            className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-surface-50
                       border-b border-surface-50 last:border-b-0 transition-colors disabled:opacity-50"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center space-x-2">
                <span className="font-medium text-surface-900 text-sm truncate">{repo.fullName}</span>
                {repo.private && (
                  <span className="chip bg-surface-100 text-surface-600">
                    Private
                  </span>
                )}
              </div>
              {repo.description && (
                <p className="text-xs text-surface-500 truncate mt-0.5">{repo.description}</p>
              )}
            </div>
            <div className="flex items-center gap-2 ml-2 shrink-0">
              {repo.language && (
                <div className="hidden items-center gap-1 sm:flex">
                  <span className={`w-2 h-2 rounded-full ${langColors[repo.language] || 'bg-surface-400'}`} />
                  <span className="text-xs text-surface-500">{repo.language}</span>
                </div>
              )}
              {repo.stars > 0 && (
                <span className="text-xs text-surface-400">{repo.stars}</span>
              )}
            </div>
          </button>
        ))}
      </div>
      {nextPage && (
        <button type="button" onClick={loadMore} className="btn-secondary mt-3" disabled={loadingRepos}>
          Load more repositories
        </button>
      )}

      {/* Manual fallback */}
      {onSwitchToManual && (
        <button
          onClick={onSwitchToManual}
          className="mt-3 rounded text-sm font-semibold text-brand-700 underline underline-offset-4 hover:text-brand-800"
        >
          Enter a public repository manually
        </button>
      )}
    </div>
  );
}

RepoSelector.propTypes = {
  onSubmit: PropTypes.func.isRequired,
  isLoading: PropTypes.bool,
  onSwitchToManual: PropTypes.func,
};

export default RepoSelector;
