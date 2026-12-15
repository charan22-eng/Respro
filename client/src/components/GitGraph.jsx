import PropTypes from 'prop-types';

const laneColors = ['#aabbff', '#a8bad4', '#c3b4d8', '#a0c1d7', '#d6c4a9', '#c9afbd', '#b6c6d9'];
const rowHeight = 62;
const laneWidth = 28;
const left = 22;
const dateLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

function GitGraph({ commits, analyzedShas, onSelectCommit, selectedSha }) {
  if (!commits.length) {
    return <p className="empty-state h-full text-sm text-surface-600">No commits to display.</p>;
  }

  const byBranch = new Map();
  commits.forEach((commit, index) => {
    const branch = commit.branch || 'main';
    const rows = byBranch.get(branch) || [];
    rows.push(index);
    byBranch.set(branch, rows);
  });

  const lanes = new Map([...byBranch.keys()].map((branch, index) => [branch, {
    x: left + index * laneWidth,
    color: laneColors[index % laneColors.length],
  }]));
  const textX = left + lanes.size * laneWidth + 8;
  const width = textX + 380;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col rounded-md border border-terminal-600 bg-terminal-900 text-terminal-100">
      <div className="shrink-0 border-b border-terminal-600 px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
          <span className="font-semibold text-terminal-100">Branches</span>
          <div className="flex items-center gap-3 text-terminal-300">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-terminal-300" /> Analyzed</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-terminal-300" /> Pending</span>
          </div>
        </div>
        <ul className="mt-2 flex max-h-16 flex-wrap gap-1.5 overflow-y-auto">
          {[...lanes.entries()].map(([branch, lane]) => (
            <li key={branch} className="chip bg-terminal-600 text-terminal-100" title={branch}>
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: lane.color }} />
              <span className="max-w-[12rem] truncate">{branch}</span>
            </li>
          ))}
        </ul>
      </div>

      <div role="region" aria-label="Commit graph" tabIndex={0} className="min-h-0 flex-1 overflow-auto rounded-b-md">
        <svg width={width} height={commits.length * rowHeight} className="min-w-full" aria-label="Recent commits by branch">
          {[...byBranch.entries()].map(([branch, rows]) => {
            const lane = lanes.get(branch);
            return (
              <line key={branch} x1={lane.x} x2={lane.x} y1={rows[0] * rowHeight + rowHeight / 2} y2={rows.at(-1) * rowHeight + rowHeight / 2} stroke={lane.color} strokeWidth="2" opacity="0.55" />
            );
          })}
          {commits.map((commit, index) => {
            const branch = commit.branch || 'main';
            const lane = lanes.get(branch);
            const y = index * rowHeight + rowHeight / 2;
            const date = new Date(commit.date);
            const message = commit.message || 'No commit message';
            const isAnalyzed = analyzedShas.has(commit.sha);
            const isSelected = selectedSha === commit.sha;

            return (
              <g
                key={commit.sha}
                role="button"
                tabIndex={0}
                aria-label={message + ' · ' + commit.sha.slice(0, 7) + (isAnalyzed ? ' · analyzed' : ' · pending')}
                aria-pressed={isSelected}
                onClick={() => onSelectCommit(commit)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectCommit(commit);
                  }
                }}
                className="diagram-focus group cursor-pointer outline-none"
              >
                <title>{message}</title>
                <rect x={4} y={y - 26} width="98%" height={52} rx={6} fill={isSelected ? 'var(--terminal-600)' : 'transparent'} className="group-hover:fill-terminal-600" />
                <circle cx={lane.x} cy={y} r={7.5} fill={isAnalyzed ? lane.color : 'var(--terminal-900)'} stroke={lane.color} strokeWidth="2.25" />
                <text x={textX} y={y - 4} className="fill-terminal-100 text-sm font-semibold">
                  {message.length > 48 ? message.slice(0, 47) + '…' : message}
                </text>
                <text x={textX} y={y + 15} className="fill-terminal-300 text-xs">
                  <tspan className="font-mono">{commit.sha.slice(0, 7)}</tspan>
                  <tspan dx="8">{commit.author || 'Unknown'}</tspan>
                  {commit.date && !Number.isNaN(date.getTime()) && <tspan dx="8">{dateLabel.format(date)} UTC</tspan>}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

GitGraph.propTypes = {
  commits: PropTypes.array.isRequired,
  analyzedShas: PropTypes.instanceOf(Set).isRequired,
  onSelectCommit: PropTypes.func.isRequired,
  selectedSha: PropTypes.string,
};

export default GitGraph;
