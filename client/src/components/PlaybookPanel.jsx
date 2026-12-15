import { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { fetchPlaybook } from '../utils/api';

function timeAgo(dateStr) {
  if (!dateStr) return '';
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// Fixed event badges with standard Tailwind colors
const eventBadge = {
  commit: 'bg-brand-100 text-brand-700',
  merge: 'bg-plum-100 text-plum-700',
  pr_open: 'bg-success-100 text-success-700',
  pr_close: 'bg-surface-100 text-surface-600',
  branch_create: 'bg-warning-100 text-warning-700',
};

function PlaybookPanel({ owner, repo, refreshKey = 0, preview = false, onOpen }) {
  const [isExpanded, setIsExpanded] = useState(true); // Start expanded by default
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [expandedContributor, setExpandedContributor] = useState(null);

  const loadPlaybook = useCallback(async () => {
    if (!owner || !repo) return;
    try {
      setLoading(true);
      const result = await fetchPlaybook(owner, repo);
      setData(result);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [owner, repo]);

  useEffect(() => {
    if (isExpanded) loadPlaybook();
  }, [refreshKey, isExpanded, loadPlaybook]);

  // Auto-refresh every 60 seconds when expanded
  useEffect(() => {
    if (!isExpanded) return;
    const interval = setInterval(loadPlaybook, 60000);
    return () => clearInterval(interval);
  }, [isExpanded, loadPlaybook]);

  const project = data?.project;
  const contributors = data?.contributors || {};
  const commits = (project?.commits || []).slice().reverse().slice(0, 20);
  const isLive = project?.lastUpdated &&
    (Date.now() - new Date(project.lastUpdated).getTime()) < 2 * 60 * 1000;

  if (preview) return (
    <section className="premium-card min-w-0 space-y-3 p-4 sm:p-5">
      <div>
        <h2 className="section-title">Playbook</h2>
        <p className="mt-1 text-xs text-surface-600">Notes from analyzed commits</p>
      </div>
      {error ? <p className="text-sm text-warning-800" role="status">Playbook notes are unavailable.</p> : (
        commits.length ? <ul className="space-y-3">
          {commits.slice(0, 2).map((commit, index) => (
            <li key={commit.sha || index} className="rounded-lg bg-surface-100 p-3">
              {commit.sha && <code className="text-[11px] text-surface-600">{commit.sha.slice(0, 7)}</code>}
              <p className="break-words text-sm text-surface-800">{commit.added || commit.message || commit.impact}</p>
            </li>
          ))}
        </ul> : <p role="status" className="text-sm text-surface-600">{loading ? 'Loading playbook notes…' : 'No analyzed commits in the playbook yet.'}</p>
      )}
      {onOpen && <button type="button" className="btn-secondary" onClick={onOpen}>Open playbook</button>}
    </section>
  );

  return (
    <div className="premium-card overflow-hidden">
      {/* Header — always visible */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        aria-expanded={isExpanded}
        className="w-full px-4 sm:px-6 py-5 flex items-center justify-between hover:bg-surface-50 transition-colors"
        style={{ color: 'var(--surface-900)' }}
      >
        <div className="flex items-center space-x-3">
          <div 
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{ background: 'var(--brand-action)' }}
          >
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <div className="text-left">
            <h3 className="text-lg font-semibold" style={{ color: 'var(--surface-900)' }}>Project Playbook</h3>
            {project && (
              <span className="text-xs" style={{ color: 'var(--surface-500)' }}>
                {project.totalCommitsTracked} events tracked
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center space-x-3">
          {project?.lastUpdated && (
            <span className="flex items-center space-x-1.5 text-xs" style={{ color: 'var(--surface-500)' }}>
              {isLive && <span className="w-2 h-2 bg-success-500 rounded-full" />}
              <span>{isLive ? 'Live' : `Updated ${timeAgo(project.lastUpdated)}`}</span>
            </span>
          )}
          <svg 
            className={`w-5 h-5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            style={{ color: 'var(--surface-400)' }}
            fill="none" stroke="currentColor" viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {/* Expanded content */}
      {isExpanded && (
        <div className="border-t border-surface-100">
          {loading && !data && (
            <div className="px-4 sm:px-6 py-12 text-center" style={{ color: 'var(--surface-400)' }}>
              <div className="w-8 h-8 border-2 border-brand-200 border-t-brand-600 rounded-full animate-spin mx-auto mb-3" />
              <span className="text-sm">Loading playbook...</span>
            </div>
          )}

          {error && (
            <div className="px-4 sm:px-6 py-4">
              <div className="bg-danger-50 border border-danger-200 rounded-xl px-4 py-3 text-sm text-danger-700">
                {error}
              </div>
            </div>
          )}

          {!project && !loading && (
            <div className="px-4 sm:px-6 py-12 text-center" style={{ color: 'var(--surface-400)' }}>
              <div className="w-12 h-12 rounded-xl bg-surface-100 flex items-center justify-center mx-auto mb-3">
                <svg className="w-6 h-6 text-surface-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <p className="text-sm">No playbook yet. Analyze a repository to initialize the playbook.</p>
            </div>
          )}

          {project && (
            <div className="px-4 sm:px-6 py-5 space-y-6">
              {/* Project Summary */}
              {project.projectSummary && (
                <div 
                  className="rounded-xl p-5 border"
                  style={{ 
                    background: 'var(--brand-50)',
                    borderColor: 'var(--brand-200)'
                  }}
                >
                  <div className="flex items-center justify-between mb-3">
                    <span 
                      className="text-xs font-semibold"
                      style={{ color: 'var(--brand-700)' }}
                    >
                      Project Narrative
                    </span>
                    {project.overallVelocity && (
                      <span 
                        className="px-2.5 py-1 text-xs font-medium rounded-lg"
                        style={{ background: 'var(--brand-100)', color: 'var(--brand-700)' }}
                      >
                        {project.overallVelocity}
                      </span>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--surface-700)' }}>
                    {project.projectSummary}
                  </p>
                  {project.techAreas?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-4">
                      {project.techAreas.map(area => (
                        <span 
                          key={area} 
                          className="px-2.5 py-1 text-xs font-medium rounded-lg"
                          style={{ background: 'var(--plum-100)', color: 'var(--plum-700)' }}
                        >
                          {area}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Commit Timeline */}
              {commits.length > 0 && (
                <div>
                  <h4 
                    className="text-sm font-semibold mb-4"
                    style={{ color: 'var(--surface-500)' }}
                  >
                    Recent Activity
                  </h4>
                  <div className="space-y-3">
                    {commits.map((commit) => (
                      <div 
                        key={commit.commitId} 
                        className="border border-surface-200 rounded-xl p-4 hover:bg-surface-50 transition-colors"
                      >
                        {/* Meta row */}
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                            <code 
                              className="text-xs font-mono px-2 py-0.5 rounded"
                              style={{ background: 'var(--surface-100)', color: 'var(--surface-500)' }}
                            >
                              {commit.shortId}
                            </code>
                            <span className={`text-xs px-2 py-0.5 rounded-lg font-medium ${eventBadge[commit.eventType] || eventBadge.commit}`}>
                              {commit.eventType.replace('_', ' ')}
                            </span>
                            <span className="text-xs font-medium" style={{ color: 'var(--surface-700)' }}>
                              {commit.author}
                            </span>
                          </div>
                          <span className="text-xs" style={{ color: 'var(--surface-400)' }}>
                            {timeAgo(commit.timestamp)}
                          </span>
                        </div>
                        {/* Before / Added / Impact */}
                        <div className="space-y-2 text-sm">
                          <div className="flex">
                            <span 
                              className="w-16 flex-shrink-0 text-xs font-semibold"
                              style={{ color: 'var(--surface-400)' }}
                            >
                              Before
                            </span>
                            <span style={{ color: 'var(--surface-500)' }}>{commit.before}</span>
                          </div>
                          <div className="flex">
                            <span 
                              className="w-16 flex-shrink-0 text-xs font-semibold"
                              style={{ color: 'var(--success-600)' }}
                            >
                              Added
                            </span>
                            <span className="font-medium" style={{ color: 'var(--surface-900)' }}>{commit.added}</span>
                          </div>
                          <div className="flex">
                            <span 
                              className="w-16 flex-shrink-0 text-xs font-semibold"
                              style={{ color: 'var(--brand-600)' }}
                            >
                              Impact
                            </span>
                            <span style={{ color: 'var(--surface-600)' }}>{commit.impact}</span>
                          </div>
                        </div>
                        {/* Keywords */}
                        {commit.keywords?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-surface-100">
                            {commit.keywords.map((kw, i) => (
                              <span 
                                key={i} 
                                className="px-2 py-0.5 text-xs font-medium rounded-md"
                                style={{ background: 'var(--brand-100)', color: 'var(--brand-700)' }}
                              >
                                {kw}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Contributor Playbooks */}
              {Object.keys(contributors).length > 0 && (
                <div>
                  <h4 
                    className="text-sm font-semibold mb-4"
                    style={{ color: 'var(--surface-500)' }}
                  >
                    Contributor Playbooks
                  </h4>
                  <div className="grid gap-3">
                    {Object.entries(contributors).map(([login, contrib]) => (
                      <div 
                        key={login} 
                        className="border border-surface-200 rounded-xl overflow-hidden bg-surface-paper hover:border-surface-300 transition-colors"
                      >
                        <button
                          onClick={() => setExpandedContributor(expandedContributor === login ? null : login)}
                          aria-expanded={expandedContributor === login}
                          className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-surface-50 text-left transition-colors"
                        >
                          <div className="flex items-center space-x-3">
                            {contrib.avatarUrl ? (
                              <img 
                                src={contrib.avatarUrl} 
                                alt={login} 
                                className="w-9 h-9 rounded-full ring-2 ring-surface-100"
                              />
                            ) : (
                              <div 
                                className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold"
                                style={{ background: 'var(--plum-100)', color: 'var(--plum-700)' }}
                              >
                                {login.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="flex items-center space-x-2">
                                <span className="text-sm font-semibold" style={{ color: 'var(--surface-900)' }}>
                                  {login}
                                </span>
                                <span 
                                  className="px-2 py-0.5 text-xs font-medium rounded-full"
                                  style={{ background: 'var(--surface-100)', color: 'var(--surface-500)' }}
                                >
                                  {contrib.totalCommits} commits
                                </span>
                              </div>
                              {contrib.primaryAreas?.length > 0 && (
                                <p className="text-xs mt-0.5" style={{ color: 'var(--surface-500)' }}>
                                  {contrib.primaryAreas.slice(0, 3).join(' • ')}
                                </p>
                              )}
                            </div>
                          </div>
                          <svg 
                            className={`w-4 h-4 transition-transform duration-200 ${expandedContributor === login ? 'rotate-180' : ''}`}
                            style={{ color: 'var(--surface-400)' }}
                            fill="none" stroke="currentColor" viewBox="0 0 24 24"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </button>

                        {expandedContributor === login && (
                          <div className="px-4 pb-4 border-t border-surface-100">
                            {contrib.contributorSummary && (
                              <div 
                                className="mt-3 mb-4 rounded-xl p-4"
                                style={{ background: 'var(--surface-50)', borderLeft: '3px solid var(--brand-500)' }}
                              >
                                <p className="text-sm leading-relaxed" style={{ color: 'var(--surface-600)' }}>
                                  {contrib.contributorSummary}
                                </p>
                              </div>
                            )}
                            <div className="space-y-2">
                              {(contrib.commits || []).slice().reverse().slice(0, 10).map(c => (
                                <div 
                                  key={c.commitId} 
                                  className="text-xs pl-3 py-2 rounded-lg hover:bg-surface-50"
                                  style={{ borderLeft: '2px solid var(--surface-200)' }}
                                >
                                  <div className="flex items-center space-x-2 mb-1">
                                    <code 
                                      className="px-1.5 py-0.5 rounded"
                                      style={{ background: 'var(--surface-100)', color: 'var(--surface-500)' }}
                                    >
                                      {c.shortId}
                                    </code>
                                    <span style={{ color: 'var(--surface-400)' }}>{timeAgo(c.timestamp)}</span>
                                  </div>
                                  <div className="font-medium" style={{ color: 'var(--surface-700)' }}>{c.added}</div>
                                  <div style={{ color: 'var(--surface-500)' }}>{c.impact}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

PlaybookPanel.propTypes = {
  preview: PropTypes.bool,
  onOpen: PropTypes.func,
  owner: PropTypes.string.isRequired,
  repo: PropTypes.string.isRequired,
  refreshKey: PropTypes.number,
};

export default PlaybookPanel;
