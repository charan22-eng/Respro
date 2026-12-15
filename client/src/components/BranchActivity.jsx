import { useId, useState } from 'react';
import PropTypes from 'prop-types';
import { repositoryTime } from '../utils/repositoryStatus';

function snapshotPlot(commits, defaultBranch) {
  const recent = commits.filter(commit => commit.sha && (commit.branch || defaultBranch)).slice(0, 12);
  const lanes = new Map();
  // The API orders commits newest first. Keep the current ref on top independently of recency.
  recent.forEach((commit, index) => {
    const name = commit.branch || defaultBranch;
    if (!lanes.has(name)) lanes.set(name, { name, points: [] });
    lanes.get(name).points.unshift({ commit, index });
  });
  const tracks = [...lanes.values()].sort((a, b) => Number(b.name === defaultBranch) - Number(a.name === defaultBranch)).slice(0, 3);
  return { tracks, recent };
}

function HistoryNotice({ repoData }) {
  const { meta, historyDays, historyScope, coverage, fetchedAt } = repoData;
  const end = Date.parse(fetchedAt);
  const knownRange = historyDays > 0 && Number.isFinite(end);
  const dates = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
  const branch = historyScope === 'default_branch' && meta.defaultBranch;
  const githubUrl = meta.htmlUrl || 'https://github.com/' + encodeURIComponent(meta.owner) + '/' + encodeURIComponent(meta.name);
  const complete = coverage?.commits === 'current' && knownRange;
  return (
    <div className="mt-4 border-t border-surface-200 pt-5">
      <p className="break-words text-base font-medium">
        {complete ? <>No commits{branch && <> on <code>{branch}</code></>} in the last {historyDays} days.</>
          : 'No commit history available in this snapshot.'}
      </p>
      {knownRange && <p className="mt-1 font-mono text-xs text-surface-600">
        {dates.formatRange(end - historyDays * 86400000, end)} UTC
      </p>}
      <a className="mt-3 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand-800 hover:underline"
        href={githubUrl + '/commits'} target="_blank" rel="noreferrer">
        View full history on GitHub <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M3 13 13 3M4 3h9v9" />
        </svg>
      </a>
    </div>
  );
}

HistoryNotice.propTypes = { repoData: PropTypes.object.isRequired };

export default function BranchActivity({ repoData, embedded = false, action }) {
  const titleId = useId();
  const [selectedSha, setSelectedSha] = useState(null);
  const { commits = [], meta = {} } = repoData;
  const { tracks, recent } = snapshotPlot(commits, meta.defaultBranch);
  const selected = tracks.flatMap(track => track.points).find(point => point.commit.sha === selectedSha)?.commit;
  const current = selected || recent[0];
  const summary = tracks.map(({ name, points }) =>
    `${name}, ${points.length} ${points.length === 1 ? 'commit' : 'commits'}, latest ${points.at(-1).commit.sha.slice(0, 7)}`
  ).join('; ');

  return (
    <section className={embedded ? 'min-w-0 py-5' : 'premium-card min-w-0 p-4 sm:p-5'} aria-labelledby={titleId}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={titleId} className="section-title">Branch activity</h2>
        {action}
      </header>
      {current ? <>
        <div role="img" className="sr-only" aria-label={summary} />
        <div className="my-3 border-y border-surface-200 py-3">
          {tracks.map(track => (
            <div key={track.name} className="flex flex-wrap items-center gap-x-3">
              <span title={track.name} className="w-full truncate font-mono text-xs text-surface-700 sm:w-28">{track.name}</span>
              <div className="relative grid h-10 min-w-[min(100%,17rem)] flex-1 items-center"
                style={{ gridTemplateColumns: 'repeat(' + recent.length + ',minmax(0,1fr))' }}>
                <span aria-hidden="true" className="absolute inset-x-0 border-t border-surface-300" />
                {track.points.map(({ commit, index }) => {
                  const active = current.sha === commit.sha;
                  const label = [track.name, commit.sha.slice(0, 7), commit.message, repositoryTime(commit.date)].filter(Boolean).join(' · ');
                  return (
                    <button type="button" key={commit.sha} className="group relative row-start-1 grid h-10 place-items-center rounded-sm"
                      style={{ gridColumn: recent.length - index }} aria-label={label} title={label} aria-pressed={selected?.sha === commit.sha}
                      onClick={() => setSelectedSha(selected?.sha === commit.sha ? null : commit.sha)}>
                      <span className={active
                        ? 'h-3.5 w-3.5 rounded-full border-2 border-surface-50 bg-brand-600 ring-1 ring-brand-600'
                        : 'h-2.5 w-2.5 rounded-full border-2 border-surface-500 bg-surface-50 group-hover:border-brand-600 group-hover:bg-brand-200'} />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="mt-1 flex flex-wrap justify-between gap-x-2 font-mono text-[11px] text-surface-600">
            <span>{repoData.historyScope === 'default_branch' ? 'Default-branch history' : 'Recent history'}</span>
            <span>Older → Newer</span>
          </div>
        </div>
        <div aria-live="polite" className="min-w-0 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <code className="break-all text-xs text-brand-800">{current.branch || meta.defaultBranch} · {current.sha.slice(0, 7)}</code>
            {selected && current !== recent[0] ?
              <button type="button" className="text-xs text-brand-700 underline underline-offset-4" onClick={() => setSelectedSha(null)}>Back to latest</button>
              : <span className="text-xs text-surface-600">Latest recorded commit</span>}
          </div>
          {selected && <div className="mt-2 break-words">
            <p className="font-medium">{selected.message || 'No commit message'}</p>
            <p className="mt-1 text-xs text-surface-600">{[selected.author, repositoryTime(selected.date)].filter(Boolean).join(' · ')}</p>
          </div>}
        </div>
      </> : <HistoryNotice repoData={repoData} />}
    </section>
  );
}

BranchActivity.propTypes = {
  repoData: PropTypes.object.isRequired,
  embedded: PropTypes.bool,
  action: PropTypes.node,
};
