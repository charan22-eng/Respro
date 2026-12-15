import { useEffect, useId, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from './Dialog';
import GitGraph from './GitGraph';
import CommitSummaryCard from './CommitSummaryCard';
import { startBackgroundAnalysis, getCommitsAnalysisStatus } from '../utils/api';

const emptyStatus = { total: 0, analyzed: 0, pending: 0, isProcessing: false, commits: [] };

function GitGraphPanel({ repoData, onClose, inline, onExpand, refreshKey, canAnalyze }) {
  const titleId = useId();
  const [selectedCommit, setSelectedCommit] = useState(null);
  const [analysisStatus, setAnalysisStatus] = useState(emptyStatus);
  const [analysisError, setAnalysisError] = useState('');
  const [starting, setStarting] = useState(false);
  const { owner, name: repo } = repoData.meta ?? {};
  const commits = repoData.commits ?? [];

  useEffect(() => {
    if (!owner || !repo) return;
    let active = true;

    const refreshStatus = () => {
      getCommitsAnalysisStatus(owner, repo)
        .then(status => { if (active) { setAnalysisStatus(status); setAnalysisError(''); } })
        .catch(() => { if (active) setAnalysisError('Commit analysis status is unavailable.'); });
    };
    refreshStatus();

    return () => {
      active = false;
    };
  }, [owner, repo, refreshKey]);

  const start = async () => {
    setStarting(true);
    setAnalysisError('');
    try {
      await startBackgroundAnalysis(owner, repo);
      setAnalysisStatus(await getCommitsAnalysisStatus(owner, repo));
    } catch (error) {
      setAnalysisError(error.message);
    } finally {
      setStarting(false);
    }
  };

  const analyzedShas = new Set(analysisStatus.commits?.filter(commit => commit.analyzed).map(commit => commit.sha));
  const analyzing = starting || analysisStatus.isProcessing;

  const content = (
      <div className={'flex flex-col ' + (inline ? 'h-[22rem]' : 'h-[min(48rem,calc(100dvh-1.75rem))]')}>
        <header className="shrink-0 border-b border-surface-200 bg-surface-50 px-3 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="order-0 min-w-0">
              <h2 id={titleId} className="section-title">{inline ? 'Branch history' : 'Git graph'}</h2>
              <p className="mt-0.5 break-all text-xs text-surface-600">{owner}/{repo} · {commits.length} {commits.length === 1 ? 'commit' : 'commits'}</p>
            </div>
            <div className="order-2 flex w-full flex-wrap items-center gap-2 sm:order-1 sm:ml-auto sm:w-auto sm:gap-3">
              {analysisStatus.total > 0 && (
                <p role="status" className="text-xs text-surface-600">
                  {analysisStatus.analyzed} of {analysisStatus.total} analyzed
                </p>
              )}
              {canAnalyze && analysisStatus.pending > 0 && (
                <button type="button" onClick={start} disabled={analyzing} className="btn-secondary px-3">
                  {analyzing ? 'Analyzing…' : 'Analyze ' + Math.min(10, analysisStatus.pending) + ' commits'}
                </button>
              )}
            </div>
            {inline
              ? <button type="button" onClick={onExpand} className="btn-secondary order-1 sm:order-2">Expand graph</button>
              : <button type="button" onClick={onClose} className="btn-ghost order-1 sm:order-2" aria-label="Close Git graph">Close</button>}
          </div>
          {analysisError && <p role="alert" className="mt-2 text-sm text-danger-700">{analysisError}</p>}
        </header>

        <div className="flex min-h-0 flex-1">
          <div className={'min-w-0 flex-1 p-2 sm:p-3 ' + (selectedCommit ? 'hidden lg:block' : '')}>
            <GitGraph commits={commits} analyzedShas={analyzedShas} onSelectCommit={setSelectedCommit} selectedSha={selectedCommit?.sha} />
          </div>
          {selectedCommit && (
            <div className="min-h-0 min-w-0 flex-1 p-2 sm:p-3 lg:w-[42%] lg:flex-none lg:border-l lg:border-surface-200">
              <CommitSummaryCard key={selectedCommit.sha} commit={selectedCommit} owner={owner} repo={repo} onClose={() => setSelectedCommit(null)} />
            </div>
          )}
        </div>
        <p className="shrink-0 border-t border-surface-200 px-3 py-2.5 text-xs text-surface-600 sm:px-5">
          Select a commit to open its analysis. Each lane shows recent activity on a branch.
        </p>
      </div>
  );

  return inline
    ? <section className="premium-card min-w-0 overflow-hidden" aria-labelledby={titleId}>{content}</section>
    : <Dialog titleId={titleId} onClose={() => selectedCommit ? setSelectedCommit(null) : onClose()} className="max-w-6xl">{content}</Dialog>;
}

GitGraphPanel.propTypes = {
  repoData: PropTypes.object.isRequired,
  onClose: PropTypes.func,
  onExpand: PropTypes.func,
  inline: PropTypes.bool,
  refreshKey: PropTypes.number,
  canAnalyze: PropTypes.bool,
};

export default GitGraphPanel;
