import { useState, useRef, useEffect } from 'react';
import PropTypes from 'prop-types';
import PlaybookPanel from '../components/PlaybookPanel';
import GitGraphPanel from '../components/GitGraphPanel';
import CommitAnalyzer from '../components/CommitAnalyzer';
import ActivityHeatmap from '../components/ActivityHeatmap';
import CommitList from '../components/CommitList';
import BranchActivity from '../components/BranchActivity';
import ContributionCalendar from '../components/ContributionCalendar';
import { githubLoginUrl } from '../utils/api';

/**
 * Activity Page - Timeline, Git Graph, Playbook, and Commit Analysis
 */
function ActivityPage({ repoData, playbookRefreshKey, onAnalyzeCommit, initialAnalyzerSha, canAnalyze, user, onAskCommit }) {
  const [activeTab, setActiveTab] = useState('commits');
  const [showGitGraph, setShowGitGraph] = useState(false);
  const [analyzerSha, setAnalyzerSha] = useState('');
  const commitAnalyzerRef = useRef(null);

  const { meta, commits, contributors } = repoData;

  // When initialAnalyzerSha changes (from external navigation), switch to analyzer tab
  useEffect(() => {
    if (initialAnalyzerSha) {
      setAnalyzerSha(initialAnalyzerSha);
      setActiveTab('analyzer');
      setTimeout(() => {
        commitAnalyzerRef.current?.scrollIntoView({ block: 'center' });
      }, 100);
    }
  }, [initialAnalyzerSha]);

  const handleAnalyzeCommit = (sha) => {
    setAnalyzerSha(sha);
    setActiveTab('analyzer');
    setTimeout(() => {
      commitAnalyzerRef.current?.scrollIntoView({ block: 'center' });
    }, 100);
    if (onAnalyzeCommit) onAnalyzeCommit(sha);
  };

  const tabs = [
    { id: 'commits', label: 'Commits', description: 'Recent commit history' },
    { id: 'playbook', label: 'Playbook', description: 'AI-generated commit summaries' },
    { id: 'heatmap', label: 'Heatmap', description: 'Activity visualization' },
    { id: 'analyzer', label: 'Analyzer', description: 'Deep commit analysis' },
  ];

  return (
    <div className="min-w-0 space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">{activeTab === 'analyzer' ? 'Commit analysis' : 'Repository activity'}</h1>
          <p className="mt-1.5 text-sm text-surface-600">{activeTab === 'analyzer' ? 'Review a change summary and open the diff at the exact revision.' : canAnalyze ? 'Select a commit to see the changes and open its analysis.' : 'Open a commit on GitHub to inspect its changes.'}</p>
        </div>
        {activeTab === 'commits' && canAnalyze && <button type="button" onClick={() => setActiveTab('analyzer')} className="btn-secondary hidden sm:inline-flex">Open analyzer</button>}
        {activeTab !== 'commits' && commits?.length > 0 && <button
          onClick={() => setShowGitGraph(true)}
          className="btn-primary"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <circle cx="6" cy="6" r="2" strokeWidth={2} />
            <circle cx="18" cy="6" r="2" strokeWidth={2} />
            <circle cx="6" cy="18" r="2" strokeWidth={2} />
            <circle cx="18" cy="18" r="2" strokeWidth={2} />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 8v2c0 2 2 4 6 4s6-2 6-4V8" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 16v-2" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 16v-2" />
          </svg>
          Open Git Graph
        </button>}
      </div>

      {/* Tab Navigation */}
      <nav className="view-tabs w-fit" aria-label="Activity views">
        {tabs.map(tab => (
          <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className="view-tab" aria-pressed={activeTab === tab.id}>
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Tab Content */}
      <div className="min-w-0">
        {/* Playbook Tab */}
        {activeTab === 'playbook' && (
          <div>
            <PlaybookPanel 
              owner={meta.owner} 
              repo={meta.name} 
              refreshKey={playbookRefreshKey}
            />
          </div>
        )}

        {/* Commits Tab */}
        {activeTab === 'commits' && (
          <div className="overview-layout grid min-w-0 items-start gap-4 lg:gap-5">
            <div className="activity-ledger">
              <BranchActivity repoData={repoData} embedded action={commits?.length > 0 && <button type="button" className="btn-secondary" onClick={() => setShowGitGraph(true)}>Expand graph</button>} />
              {commits?.length > 0 && <div className="border-t border-surface-900 pt-5">
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="section-title">Recent commits</h2>
                  <span className="text-xs text-surface-600">{commits?.length || 0} commits</span>
                </div>
                <CommitList commits={commits} owner={meta.owner} repo={meta.name} onAnalyze={canAnalyze ? handleAnalyzeCommit : undefined} />
              </div>}
            </div>
            <div className="review-column">
              <div className="hidden lg:block"><ContributionCalendar commits={commits} fetchedAt={repoData.fetchedAt} /></div>
              <PlaybookPanel owner={meta.owner} repo={meta.name} refreshKey={playbookRefreshKey} preview onOpen={() => setActiveTab('playbook')} />
            </div>
          </div>
        )}

        {/* Heatmap Tab */}
        {activeTab === 'heatmap' && (
          <div className="space-y-5">
            <ActivityHeatmap commits={commits} fetchedAt={repoData.fetchedAt} defaultBranch={meta.defaultBranch} />
            <ContributionCalendar commits={commits} fetchedAt={repoData.fetchedAt} />
            
            <dl className="flex flex-wrap gap-x-10 gap-y-3 border-y border-surface-300 py-4 text-sm">
              <div><dt className="text-surface-600">Commits in snapshot</dt><dd className="font-mono text-xl">{commits?.length ?? '—'}</dd></div>
              <div><dt className="text-surface-600">Contributors</dt><dd className="font-mono text-xl">{contributors?.length ?? '—'}</dd></div>
            </dl>
          </div>
        )}

        {/* Analyzer Tab */}
        {activeTab === 'analyzer' && (
          <div className="space-y-4" ref={commitAnalyzerRef}>
            {canAnalyze ? <CommitAnalyzer
              owner={meta.owner}
              repo={meta.name}
              initialSha={analyzerSha}
              onAskCommit={onAskCommit}
            /> : <div className="premium-card space-y-3 p-4 sm:p-6">
              <h2 className="section-title">Commit analysis</h2>
              <p className="text-sm text-surface-600">Commit analysis is available to GitHub collaborators with workspace access.</p>
              {!user && <a className="btn-primary" href={githubLoginUrl()}>Sign in with GitHub</a>}
            </div>}
            {canAnalyze && <PlaybookPanel owner={meta.owner} repo={meta.name} refreshKey={playbookRefreshKey} preview onOpen={() => setActiveTab('playbook')} />}
          </div>
        )}
      </div>

      {/* Git Graph Modal */}
      {showGitGraph && (
        <GitGraphPanel
          repoData={repoData}
          onClose={() => setShowGitGraph(false)}
          refreshKey={playbookRefreshKey}
          canAnalyze={canAnalyze}
        />
      )}
    </div>
  );
}

ActivityPage.propTypes = {
  repoData: PropTypes.shape({
    meta: PropTypes.shape({
      owner: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
    }).isRequired,
    commits: PropTypes.array,
    contributors: PropTypes.array,
  }).isRequired,
  playbookRefreshKey: PropTypes.number,
  onAnalyzeCommit: PropTypes.func,
  initialAnalyzerSha: PropTypes.string,
  canAnalyze: PropTypes.bool,
  user: PropTypes.object,
  onAskCommit: PropTypes.func,
};

export default ActivityPage;
