import PropTypes from 'prop-types';
import PulseSummary from '../components/PulseSummary';
import BlockerPanel from '../components/BlockerPanel';
import StatsGrid from '../components/StatsGrid';
import BranchActivity from '../components/BranchActivity';
import RevisionList from '../components/RevisionList';
import ActivityHeatmap from '../components/ActivityHeatmap';
import ContributorHeatmap from '../components/ContributorHeatmap';
import BranchList from '../components/BranchList';
import PullRequestList, { currentForecast } from '../components/PullRequestList';
import IssueList from '../components/IssueList';
import ContributorList from '../components/ContributorList';
import { isSyncActive, repositoryTime } from '../utils/repositoryStatus';

function OverviewPage({ repoData, summary, summaryError, aiPending, workspace, forecastLoading, onAnalyzeCommit, onViewChange, syncStatus, syncState }) {
  const { meta, commits = [], branches = [], pullRequests = [], issues, contributors, blockers, coverage = {}, fetchedAt } = repoData;
  const githubUrl = meta.htmlUrl || 'https://github.com/' + encodeURIComponent(meta.owner) + '/' + encodeURIComponent(meta.name);
  const branch = meta.defaultBranch;
  const defaultCommits = commits.filter(commit => !commit.branch || !branch || commit.branch === branch);
  const shortSha = defaultCommits[0]?.sha?.slice(0, 7);
  const syncedAt = repositoryTime(fetchedAt);
  const snapshotHeld = isSyncActive(syncState) || syncState === 'failed';
  const cutoff = (Date.parse(fetchedAt) || Date.now()) - 7 * 86400000;
  const commitsThisWeek = defaultCommits.filter(commit => Date.parse(commit.date) >= cutoff).length;
  const activePulls = workspace?.open ?? pullRequests;
  const unreviewed = workspace?.open?.filter(pull => !pull.isDraft && !pull.reviewedAt);
  const conflictCount = workspace?.open?.filter(pull => currentForecast(pull)?.mergeState === 'conflict').length;
  const sourceCount = (key, number) => coverage[key] === 'unavailable' && !number ? '—' : number;
  const metrics = [
    { label: 'Commits', value: sourceCount('commits', commitsThisWeek), detail: 'Past 7 days' },
    { label: 'Branches', value: sourceCount('branches', branches.length), detail: `${branches.filter(branch => branch.hasOpenPR).length} with open PRs` },
    { label: unreviewed ? 'Waiting for review' : 'Open pull requests', value: sourceCount('pullRequests', unreviewed?.length ?? activePulls.length), detail: unreviewed ? `${unreviewed.filter(pull => pull.hoursOpen >= 24).length} open at least 24h` : 'GitHub snapshot' },
    { label: 'Confirmed conflicts', value: conflictCount ?? '—', detail: conflictCount == null ? 'Workspace forecasts' : 'Current base and head' },
  ];

  return (
    <div className="min-w-0 space-y-4 lg:space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <div className="min-w-0">
          <h1 className="page-title">Repository overview</h1>
          {meta.description && <p className="mt-1 max-w-[64ch] break-words text-sm leading-6 text-surface-600">{meta.description}</p>}
        </div>
        <div className="flex w-full items-center justify-between gap-2 lg:w-auto">
          <span className={'status-badge status-dot ' + (snapshotHeld ? 'bg-warning-100 text-warning-800' : 'bg-success-100 text-success-800')}>{snapshotHeld ? 'Last available snapshot' : 'Snapshot current'}</span>
          {syncedAt && <time dateTime={fetchedAt} className="text-right font-mono text-[11px] text-surface-600 lg:hidden">{syncedAt}</time>}
        </div>
      </header>

      {syncStatus}

      <div className="overview-layout grid min-w-0 items-start gap-4 lg:gap-5">
        <div className="activity-ledger">
          <BranchActivity repoData={repoData} embedded action={commits.length > 0 && <button type="button" className="btn-primary" onClick={() => onViewChange('activity')}>Open activity <span aria-hidden="true">→</span></button>} />
          {commits.length > 0 && <RevisionList commits={defaultCommits} githubUrl={githubUrl} onAnalyzeCommit={onAnalyzeCommit} />}
        </div>
        <div className="review-column">
          <PullRequestList pullRequests={activePulls} coverage={coverage.pullRequests} forecastLoading={forecastLoading}
            onOpenQueue={workspace ? () => onViewChange('team') : undefined} onOpenCollisions={() => onViewChange('collaboration')}
            onAnalyzeCommit={onAnalyzeCommit} githubUrl={githubUrl} />
          {(commits.length > 0 || activePulls.length > 0 || summary || aiPending || summaryError) && <PulseSummary summary={summary} summaryError={summaryError} aiPending={aiPending} branch={branch} shortSha={shortSha} syncedAt={syncedAt} onOpenActivity={() => onViewChange('activity')} />}
        </div>
      </div>

      <dl aria-label="Repository metrics" className="metrics-strip">
        {metrics.map(metric => <div key={metric.label} className="space-y-1">
          <dt className="text-xs font-medium text-surface-700 sm:text-sm">{metric.label}</dt>
          <dd className="text-3xl font-semibold leading-tight tracking-tight tabular-nums">{metric.value}</dd>
          <dd className="text-xs leading-4 text-surface-600">{metric.detail}</dd>
        </div>)}
      </dl>
      {!!blockers?.length && <BlockerPanel blockers={blockers} />}

      <details className="premium-card">
        <summary className="cursor-pointer rounded-md px-4 py-3 text-sm font-semibold">Repository details</summary>
        <div className="space-y-4 border-t border-surface-200 p-4">
          <StatsGrid commits={commits} branches={branches} pullRequests={pullRequests} issues={issues} contributors={contributors} />
          <div className="grid min-w-0 items-start gap-4 2xl:grid-cols-2">
            <ActivityHeatmap commits={commits} fetchedAt={fetchedAt} defaultBranch={branch} />
            <ContributorHeatmap contributors={contributors} />
          </div>
          <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
            <BranchList branches={branches ?? []} />
            <IssueList issues={issues ?? []} />
            <ContributorList contributors={contributors} commits={commits} owner={meta.owner} repo={meta.name} onAnalyzeCommit={onAnalyzeCommit} />
          </div>
        </div>
      </details>
    </div>
  );
}

OverviewPage.propTypes = {
  repoData: PropTypes.object.isRequired,
  summary: PropTypes.object,
  summaryError: PropTypes.string,
  aiPending: PropTypes.bool,
  workspace: PropTypes.object,
  forecastLoading: PropTypes.bool,
  onAnalyzeCommit: PropTypes.func,
  onViewChange: PropTypes.func.isRequired,
  syncStatus: PropTypes.node,
  syncState: PropTypes.string,
};

export default OverviewPage;
