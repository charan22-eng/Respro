import { useId, useState } from 'react';
import PropTypes from 'prop-types';
import { repositoryTime } from '../utils/repositoryStatus';
import Dialog from './Dialog';

const forecasts = {
  conflict: ['Confirmed conflict', 'bg-danger-100 text-danger-800', 'Git reproduced a conflict at the revisions below.'],
  clean: ['Clean forecast', 'bg-success-100 text-success-800', 'Git merged the revisions below without a content conflict.'],
  unavailable: ['Test unavailable', 'bg-warning-100 text-warning-800', 'The merge test could not complete at these revisions.'],
  stale: ['Recheck needed', 'bg-warning-100 text-warning-800', 'The source or target changed while the merge test was running.'],
};

export function currentForecast(pull) {
  const { forecast, headSha, baseSha, isDraft } = pull;
  return !isDraft && headSha && baseSha && forecast?.headSha === headSha && forecast.baseSha === baseSha ? forecast : null;
}

function ForecastBadge({ pull, compact }) {
  const status = currentForecast(pull)?.mergeState;
  const [label, colors] = pull.isDraft
    ? ['Draft', 'bg-surface-100 text-surface-700']
    : forecasts[status] || ['No current forecast', 'bg-surface-100 text-surface-700'];
  const shortLabel = status === 'conflict' ? 'Conflict' : label === 'No current forecast' ? 'No forecast' : label;
  return <span title={compact ? label : undefined} className={'status-badge status-dot ' + colors}>{compact ? shortLabel : label}</span>;
}

function ageLabel(pull) {
  const hours = Number.isFinite(pull.hoursOpen) ? pull.hoursOpen : (Date.now() - Date.parse(pull.createdAt)) / 3600000;
  if (!Number.isFinite(hours) || hours < 0) return '—';
  if (hours < 1) return '<1h';
  return hours < 48 ? Math.floor(hours) + 'h' : Math.floor(hours / 24) + 'd';
}

function GitEvidence({ pull, evidenceId, onClose, onOpenCollisions, onAnalyzeCommit, githubUrl }) {
  const forecast = currentForecast(pull);
  const conflicts = forecast?.conflictedFiles || [];
  const overlaps = forecast?.overlaps || [];
  const checkedAt = repositoryTime(forecast?.checkedAt);
  const source = pull.url || (githubUrl && githubUrl + '/pull/' + pull.number);
  const description = forecasts[forecast?.mergeState]?.[2]
    || (pull.isDraft ? 'Merge forecasts run for pull requests ready for review.' : 'There is no completed merge test for this revision pair.');
  const coverageNote = [checkedAt && 'Checked ' + checkedAt, forecast?.coverage === 'partial' && 'Partial forecast coverage'].filter(Boolean).join(' · ');

  return (
    <Dialog titleId={evidenceId} onClose={onClose} className="max-w-lg">
      <div className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto">
      <header className="flex items-center justify-between gap-3 border-b border-surface-200 bg-surface-50 px-4 py-3 sm:px-5">
        <div>
          <p className="font-mono text-[11px] text-surface-600">PR #{pull.number}</p>
          <h2 id={evidenceId} className="card-title">Git evidence</h2>
        </div>
        <button className="btn-ghost" type="button" onClick={onClose}>Close</button>
      </header>
      <div className="space-y-4 p-4">
        <div aria-live="polite">
          <h3 className="mb-2 break-words text-lg font-bold leading-snug">{pull.title}</h3>
          <ForecastBadge pull={pull} />
        </div>
        <div>
          <h4 className="text-sm font-semibold">Merge forecast</h4>
          <p className="mt-1 text-xs leading-5 text-surface-600">{description}</p>
        </div>
        <dl className="divide-y divide-terminal-600 rounded-md bg-terminal-900 px-3 font-mono text-xs text-terminal-100">
          {[
            ['Base', pull.baseBranch, pull.baseSha],
            ['Head', pull.branch, pull.headSha],
          ].map(([label, branch, sha]) => (
            <div className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-start gap-2 py-2.5" key={label}>
              <dt className="text-terminal-300">{label}</dt>
              <dd className="break-all">{branch || 'Unavailable'}</dd>
              <dd className="text-terminal-300" title={sha}>{sha?.slice(0, 7) || '—'}</dd>
            </div>
          ))}
        </dl>
        {conflicts.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-sm font-semibold">{conflicts.length === 1 ? 'Conflicting file' : 'Conflicting files'}</h4>
            <ul className="max-h-40 space-y-1.5 overflow-y-auto">
              {conflicts.map(file => <li className="break-all rounded-md border border-surface-200 bg-surface-50 px-2.5 py-2 font-mono text-xs" key={file}>{file}</li>)}
            </ul>
          </div>
        )}
        {overlaps.length > 0 && <p className="text-xs leading-5 text-surface-600">Shared files with {overlaps.map(item => '#' + item.number).join(', ')}.</p>}
        {coverageNote && <p className="break-words text-xs text-surface-600">{coverageNote}</p>}
        <div className="flex flex-wrap gap-2">
          {(conflicts.length > 0 || overlaps.length > 0) && <button type="button" className="btn-primary" onClick={onOpenCollisions}>Open collision radar</button>}
          {onAnalyzeCommit && pull.headSha && <button type="button" className="btn-secondary" onClick={() => onAnalyzeCommit(pull.headSha)}>Analyze head commit</button>}
          {source && <a className="btn-ghost" href={source} target="_blank" rel="noreferrer">View on GitHub</a>}
        </div>
      </div>
      </div>
    </Dialog>
  );
}

export default function PullRequestList({ pullRequests, coverage, forecastLoading, onOpenQueue, onOpenCollisions, onAnalyzeCommit, githubUrl }) {
  const [selection, setSelection] = useState(null);
  const evidenceId = useId();
  const headingId = useId();
  const rows = pullRequests.slice(0, 3);
  const selected = pullRequests.find(pull => pull.number === selection);
  const incomplete = coverage === 'partial' || coverage === 'unavailable';
  const closeEvidence = () => setSelection(null);

  return (
    <section aria-labelledby={headingId} className="premium-card min-w-0 space-y-3 p-4 sm:p-5">
        <header>
          <h2 id={headingId} className="section-title">Review next</h2>
          <p className="mt-1 text-xs text-surface-600">
            {pullRequests.length} {incomplete ? 'observed open' : 'open'} {pullRequests.length === 1 ? 'pull request' : 'pull requests'}
            {incomplete && ' · ' + (coverage === 'partial' ? 'Partial GitHub coverage' : 'Latest GitHub fetch unavailable')}
          </p>
        </header>
        {forecastLoading && <p role="status" className="text-xs text-surface-600">Loading merge forecasts…</p>}
        {!rows.length ? (
          <div className={'rounded-lg p-3 ' + (incomplete ? 'bg-warning-50' : 'bg-success-50')}>
            <h3 className="text-sm font-semibold">{incomplete ? 'Review coverage is limited' : 'Review queue is clear'}</h3>
            <p className="mt-1 text-sm text-surface-600">{coverage === 'unavailable' ? 'Pull request data is currently unavailable from GitHub.' : 'No open pull requests in the available snapshot.'}</p>
          </div>
        ) : (
          <ul className="divide-y divide-surface-200">
              {rows.map((pull, index) => (
                <li key={pull.number} className={index > 0 ? 'hidden sm:list-item' : undefined}>
                  <button type="button" className="flex min-h-[4.5rem] w-full items-center gap-2.5 rounded-lg py-2.5 text-left hover:bg-surface-100 focus-visible:outline-offset-[-2px]" aria-haspopup="dialog" onClick={() => setSelection(pull.number)}>
                    <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-surface-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="18" cy="18" r="3" /><circle cx="6" cy="6" r="3" /><path d="M6 9v12M18 15V9a4 4 0 0 0-4-4h-3m3-3-3 3 3 3" />
                    </svg>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-semibold leading-snug">{pull.title}</span>
                      <span className="mt-1 block break-words text-xs text-surface-600">#{pull.number} · {pull.author || 'Unknown'} · {ageLabel(pull)}</span>
                    </span>
                    <span className="max-w-[8.25rem] shrink-0"><ForecastBadge pull={pull} compact /></span>
                  </button>
                </li>
              ))}
          </ul>
        )}
        {onOpenQueue ? <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onOpenQueue}>Open review queue</button>
          : githubUrl && <a className="btn-secondary w-full sm:w-auto" href={githubUrl + '/pulls'} target="_blank" rel="noreferrer">View pull requests on GitHub</a>}
        {selected && <GitEvidence pull={selected} evidenceId={evidenceId} onClose={closeEvidence} onOpenCollisions={onOpenCollisions} onAnalyzeCommit={onAnalyzeCommit} githubUrl={githubUrl} />}
    </section>
  );
}

ForecastBadge.propTypes = { pull: PropTypes.object.isRequired, compact: PropTypes.bool };
GitEvidence.propTypes = {
  pull: PropTypes.object.isRequired, evidenceId: PropTypes.string.isRequired, onClose: PropTypes.func.isRequired,
  onOpenCollisions: PropTypes.func.isRequired, onAnalyzeCommit: PropTypes.func, githubUrl: PropTypes.string,
};
PullRequestList.propTypes = {
  pullRequests: PropTypes.array.isRequired, coverage: PropTypes.string, forecastLoading: PropTypes.bool,
  onOpenQueue: PropTypes.func, onOpenCollisions: PropTypes.func.isRequired, onAnalyzeCommit: PropTypes.func,
  githubUrl: PropTypes.string,
};
