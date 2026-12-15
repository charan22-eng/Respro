import PropTypes from 'prop-types';

const dayLabel = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function ActivityHeatmap({ commits = [], range = 7, fetchedAt, defaultBranch }) {
  const end = new Date(Date.parse(fetchedAt) || Date.now());
  const start = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() - range + 1);
  const day = 86400000;
  const span = Math.ceil(range / 7);
  const buckets = Array.from({ length: Math.ceil(range / span) }, (_, index) => {
    const from = index * span;
    return { date: new Date(start + from * day), until: new Date(start + Math.min(from + span - 1, range - 1) * day), primary: 0, other: 0 };
  });

  for (const commit of commits ?? []) {
    const offset = Math.floor((Date.parse(commit.date) - start) / day);
    if (!(offset >= 0 && offset < range)) continue;
    const bucket = buckets[Math.floor(offset / span)];
    if (!defaultBranch || !commit.branch || commit.branch === defaultBranch) bucket.primary++;
    else bucket.other++;
  }

  const max = Math.max(1, ...buckets.map(bucket => Math.max(bucket.primary, bucket.other)));
  const total = buckets.reduce((sum, bucket) => sum + bucket.primary + bucket.other, 0);
  const hasOtherBranches = buckets.some(bucket => bucket.other > 0);

  return (
    <section className="premium-card min-w-0 p-4 sm:p-5" aria-label="Commit activity">
      <header className="mb-4">
        <h2 className="section-title">Commit activity</h2>
        <p className="mt-1 text-xs text-surface-600">Last {range} days · UTC</p>
      </header>
      {hasOtherBranches && <p className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-surface-700"><span className="status-dot inline-flex items-center gap-1.5 before:text-brand-action">Default branch</span><span className="status-dot inline-flex items-center gap-1.5 before:text-terminal-400">Other branches</span></p>}
      <ul className="grid gap-1.5 sm:gap-3" style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}>
        {buckets.map(({ date, until, primary, other }) => {
          const count = primary + other;
          const label = (span === 1 ? fullDate.format(date) : shortDate.formatRange(date, until)) + ` · ${count} ${count === 1 ? 'commit' : 'commits'}`
            + (hasOtherBranches ? `, ${primary} on the default branch and ${other} on other branches` : '');
          return (
            <li key={date.toISOString()} title={label} className="min-w-0 text-center">
              <span className="sr-only">{label}</span>
              <div aria-hidden="true" className="relative mt-5 flex h-28 items-end justify-center gap-1 border-b border-surface-300">
                {count > 0 && <span className="absolute font-mono text-[11px] text-surface-700"
                  style={{ bottom: (Math.max(primary, other) / max * 100) + '%' }}>{count}</span>}
                <div className="w-2/5 max-w-[1.5rem] rounded-t-sm bg-brand-action" style={{ height: (primary / max * 100) + '%' }} />
                {hasOtherBranches && <div className="w-1/3 max-w-[1rem] rounded-t-sm bg-terminal-400" style={{ height: (other / max * 100) + '%' }} />}
              </div>
              <p aria-hidden="true" className="mt-1.5 text-[10px] text-surface-600 sm:text-xs">{span === 1 ? dayLabel.format(date) : shortDate.format(date)}</p>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 border-t border-surface-200 pt-3 text-sm text-surface-600">
        <strong className="font-semibold text-surface-900">{total}</strong> {total === 1 ? 'commit' : 'commits'} in the displayed period
      </p>
    </section>
  );
}

ActivityHeatmap.propTypes = {
  commits: PropTypes.array,
  range: PropTypes.number,
  fetchedAt: PropTypes.string,
  defaultBranch: PropTypes.string,
};

export default ActivityHeatmap;
