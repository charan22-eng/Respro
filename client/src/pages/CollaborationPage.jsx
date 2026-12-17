import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useMutation, useQuery } from '@tanstack/react-query';
import ContributorList from '../components/ContributorList';
import ContributorHeatmap from '../components/ContributorHeatmap';
import ContributionCalendar from '../components/ContributionCalendar';
import { getCollisions, setCollisionReviewed } from '../utils/api';

const tabs = [
  ['collisions', 'Collision radar'],
  ['contributors', 'Contributors'],
  ['heatmap', 'Activity map'],
];

function CollaborationPage({ repoData, workspaceKey, onAnalyzeCommit, playbookRefreshKey = 0, canReview, onOpenQueue }) {
  const [activeTab, setActiveTab] = useState('collisions');
  const { meta, commits = [], contributors = [], fetchedAt } = repoData;
  const { data, isFetching, isPending, error, refetch } = useQuery({
    queryKey: ['collisions', meta.owner, meta.name, workspaceKey],
    queryFn: ({ signal }) => getCollisions(meta.owner, meta.name, signal),
    enabled: activeTab === 'collisions',
    retry: false,
  });
  const review = useMutation({
    mutationFn: ({ id, isResolved }) => setCollisionReviewed(meta.owner, meta.name, id, !isResolved),
    onSuccess: () => refetch(),
  });

  useEffect(() => {
    if (playbookRefreshKey > 0 && activeTab === 'collisions') refetch({ cancelRefetch: false });
  }, [playbookRefreshKey, activeTab, refetch]);

  const collisions = data?.collisions ?? [];
  const active = collisions.filter(item => !item.isResolved);
  const conflicts = active.filter(item => item.overlapDetails?.isGroundTruthConflict).length;
  const cutoff = (Date.parse(fetchedAt) || Date.now()) - 7 * 86400000;
  const byAuthor = new Map();
  for (const commit of commits) {
    const login = commit.author?.login ?? commit.author;
    if (login && Date.parse(commit.date) >= cutoff) byAuthor.set(login, (byAuthor.get(login) || 0) + 1);
  }
  const people = [...byAuthor].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const githubUrl = meta.htmlUrl || 'https://github.com/' + encodeURIComponent(meta.owner) + '/' + encodeURIComponent(meta.name);

  return (
    <div className="min-w-0 space-y-4 lg:space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">Collaboration</h1>
          <p className="mt-1.5 text-sm text-surface-600">{activeTab === 'collisions' ? 'Check which pull requests touch the same files before merging.' : meta.owner + '/' + meta.name}</p>
        </div>
        {activeTab === 'collisions' && <button type="button" className="btn-secondary" onClick={() => refetch()} disabled={isFetching}>Refresh forecasts</button>}
      </header>
      <nav className="view-tabs w-fit" aria-label="Collaboration views">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setActiveTab(id)} className="view-tab px-2.5" aria-pressed={activeTab === id}>{label}</button>
        ))}
      </nav>

      {activeTab === 'contributors' && <ContributorList contributors={contributors} commits={commits}
        owner={meta.owner} repo={meta.name} onAnalyzeCommit={onAnalyzeCommit} />}
      {activeTab === 'heatmap' && <ContributorHeatmap contributors={contributors} />}

      {activeTab === 'collisions' && <>
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:gap-8">
          <div className="min-w-0 space-y-3">
            {isPending && !error && <p role="status" className="premium-card p-5 text-sm text-surface-600">Loading merge forecasts…</p>}
            {error && <section className="premium-card space-y-3 p-5">
              <h2 className="section-title">Could not load forecasts</h2>
              <p role="alert" className="break-words text-sm text-surface-600">{error.message}</p>
              <button type="button" className="btn-secondary" onClick={() => refetch()}>Try again</button>
            </section>}
            {review.isError && <p role="alert" className="rounded-lg bg-danger-50 p-3 text-sm text-danger-800">{review.error.message}</p>}
            {data && !collisions.length && <section className="premium-card space-y-2 p-5">
              <h2 className="section-title">{data.coverage === 'not_analyzed' ? 'No pull requests analyzed yet' : data.coverage === 'partial' ? 'Collision checks are incomplete' : 'No collisions in the completed forecasts'}</h2>
              <p className="text-sm text-surface-600">{data.coverage === 'not_analyzed' ? 'Connect the GitHub App and queue a forecast from Team operations.' : data.coverage === 'partial' ? 'Some comparisons are missing, outdated or sampled. Review changed files and rerun forecasts from Team operations.' : 'Completed forecasts found no conflicts or shared files.'}</p>
              {onOpenQueue && <button type="button" className="btn-secondary" onClick={onOpenQueue}>Open review queue</button>}
            </section>}
            {collisions.map((collision, index) => {
              const confirmed = collision.overlapDetails?.isGroundTruthConflict;
              return (
                <article key={collision.id || index} className="premium-card min-w-0 space-y-3 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="section-title">{confirmed ? 'Confirmed merge conflict' : 'Shared change'}</h2>
                    {collision.isResolved && <span className="status-badge status-dot bg-success-100 text-success-800">Reviewed</span>}
                  </div>
                  <div className="rounded-lg bg-surface-100 p-3">
                    <code className="block break-all text-xs">{collision.file}</code>
                    <div className="mt-1 flex flex-wrap items-baseline gap-2 text-xs text-surface-600">
                      <span>{confirmed ? 'Conflict reproduced by Git' : 'Shared file in open pull requests'}</span>
                      {collision.pullRequests?.map(number => <a key={number} className="font-mono text-brand-800 underline" href={githubUrl + '/pull/' + number} target="_blank" rel="noreferrer">PR #{number}</a>)}
                    </div>
                  </div>
                  <p className="break-words text-sm text-surface-700">{collision.suggestion}</p>
                  {collision.authors?.length > 0 && <p className="break-words text-sm text-surface-600">
                    Contributors · {collision.authors.map(author => typeof author === 'string' ? author : author.login || author.name || 'Unknown').join(', ')}
                  </p>}
                  {collision.overlapDetails?.functions?.length > 0 && <p className="break-words text-xs text-surface-600">
                    Shared functions · <code>{collision.overlapDetails.functions.slice(0, 3).join(', ')}</code>
                  </p>}
                  {collision.overlapDetails?.conflictDiff && <pre className="overflow-x-auto rounded-md bg-terminal-900 p-3 text-xs text-terminal-100"><code>{collision.overlapDetails.conflictDiff}</code></pre>}
                  <div className="flex flex-wrap gap-2">
                    {onOpenQueue && <button type="button" className="btn-primary" onClick={onOpenQueue}>Open review queue</button>}
                    {canReview && collision.id && <button type="button" className="btn-secondary" disabled={review.isPending}
                      onClick={() => review.mutate({ id: collision.id, isResolved: collision.isResolved })}>{collision.isResolved ? 'Reopen finding' : 'Mark reviewed'}</button>}
                  </div>
                </article>
              );
            })}
          </div>
          <aside className="min-w-0 space-y-4">
            <section className="premium-card p-4 sm:p-5">
              <h2 className="section-title">Contributors</h2>
              <p className="mt-1 text-xs text-surface-600">Active in the last 7 days of the snapshot</p>
              {people.length ? <ul className="mt-2 divide-y divide-surface-200">
                {people.map(([login, count]) => <li key={login} className="flex items-center gap-2 py-2.5">
                  <span className="avatar shrink-0" aria-hidden="true">{login.slice(0, 1).toUpperCase()}</span>
                  <span className="min-w-0 flex-1 break-words text-sm font-medium">{login}</span>
                  <span className="shrink-0 font-mono text-[11px] text-surface-600">{count} {count === 1 ? 'commit' : 'commits'}</span>
                </li>)}
              </ul> : <p className="mt-3 text-sm text-surface-600">No contributor commits in this period.</p>}
              <button type="button" className="btn-ghost mt-2" onClick={() => setActiveTab('contributors')}>All contributors</button>
            </section>
            <ContributionCalendar commits={commits} fetchedAt={fetchedAt} />
          </aside>
        </div>
        {data && <section className="premium-card space-y-2 p-4 sm:p-5">
          <h2 className="section-title">Forecast coverage</h2>
          <p className="text-sm text-surface-600">Git checks use the current base and head when both revisions are accessible.</p>
          <div className="flex flex-wrap gap-2">
            {data.stats && <span className="status-badge status-dot bg-success-100 text-success-800">{data.stats.analyzed} of {data.stats.eligible} pull requests checked</span>}
            <span className="status-badge status-dot bg-danger-100 text-danger-800">{conflicts} confirmed conflict {conflicts === 1 ? 'path' : 'paths'}</span>
            <span className="status-badge status-dot bg-plum-100 text-plum-800">{active.length - conflicts} shared changes</span>
            {data.coverage === 'partial' && <span className="status-badge status-dot bg-warning-100 text-warning-800">Partial coverage</span>}
          </div>
        </section>}
      </>}
    </div>
  );
}

CollaborationPage.propTypes = {
  repoData: PropTypes.object.isRequired,
  workspaceKey: PropTypes.string.isRequired,
  playbookRefreshKey: PropTypes.number,
  onAnalyzeCommit: PropTypes.func,
  canReview: PropTypes.bool,
  onOpenQueue: PropTypes.func,
};

export default CollaborationPage;
