import { useId, useState } from 'react';
import PropTypes from 'prop-types';
import { repositoryTime } from '../utils/repositoryStatus';

export default function RevisionList({ commits, githubUrl, onAnalyzeCommit }) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const row = 'flex w-full min-w-0 items-center justify-between gap-3 rounded-md py-3.5 text-left text-sm hover:bg-surface-100';
  return (
    <section aria-labelledby={titleId} className="border-t border-surface-900 pt-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={titleId} className="section-title">Latest commits</h2>
        <p className="text-xs text-surface-600">Default branch</p>
      </header>
      {commits.length ? (
        <ol className="mt-2 divide-y divide-surface-200">
          {commits.slice(0, expanded ? 12 : 5).map(commit => {
            const sha = commit.sha.slice(0, 7);
            const message = commit.message || 'No commit message';
            const time = repositoryTime(commit.date);
            const details = <>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[15px] font-medium tracking-[-0.015em]">{message}</span>
                <span className="mt-1 block break-words text-xs text-surface-600">
                  {commit.author || 'Unknown'}{time && <> · <time dateTime={commit.date}>{time}</time></>}
                </span>
              </span>
              <code className="shrink-0 text-xs text-brand-800">{sha}</code>
            </>;
            return <li key={commit.sha} className="grid grid-cols-[0.75rem_minmax(0,1fr)] gap-3">
              <span aria-hidden="true" className="revision-marker" />
              {onAnalyzeCommit ? <button type="button" className={row} aria-label={'Analyze commit ' + sha + ' · ' + message} onClick={() => onAnalyzeCommit(commit.sha)}>{details}</button>
                : <a className={row} href={githubUrl + '/commit/' + commit.sha} target="_blank" rel="noreferrer">{details}</a>}
            </li>;
          })}
        </ol>
      ) : <p className="py-4 text-sm text-surface-600">No recent commits on the default branch.</p>}
      {commits.length > 5 && <button type="button" aria-expanded={expanded} className="btn-ghost text-brand-800" onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show fewer commits' : 'Show ' + Math.min(7, commits.length - 5) + ' more'}
      </button>}
    </section>
  );
}

RevisionList.propTypes = {
  commits: PropTypes.array.isRequired,
  githubUrl: PropTypes.string.isRequired,
  onAnalyzeCommit: PropTypes.func,
};
