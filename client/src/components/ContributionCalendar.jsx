import PropTypes from 'prop-types';

const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const tones = ['bg-surface-100', 'bg-brand-100', 'bg-brand-300', 'bg-brand-500', 'bg-brand-action'];
const day = 86400000;

export default function ContributionCalendar({ commits = [], fetchedAt }) {
  const date = new Date(Date.parse(fetchedAt) || Date.now());
  const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const endOfWeek = end + (7 - date.getUTCDay()) % 7 * day;
  const start = endOfWeek - 27 * day;
  const counts = new Map();
  for (const commit of commits) {
    const key = Math.floor(Date.parse(commit.date) / day) * day;
    if (key >= start && key <= end) counts.set(key, (counts.get(key) || 0) + 1);
  }
  const max = Math.max(1, ...counts.values());
  const sum = [...counts.values()].reduce((total, count) => total + count, 0);

  return (
    <section className="premium-card min-w-0 p-4 sm:p-5" aria-label="Contribution heatmap">
      <h2 className="section-title">Contribution heatmap</h2>
      <p className="mt-1 text-xs text-surface-600">Observed commits over four calendar weeks · UTC</p>
      <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
        {weekdayLabels.map(label => <span key={label} aria-hidden="true" className="text-[10px] text-surface-600">{label}</span>)}
        {Array.from({ length: 28 }, (_, index) => {
          const time = start + index * day;
          if (time > end) return <span key={time} aria-hidden="true" />;
          const count = counts.get(time) || 0;
          const label = `${dateLabel.format(time)} · ${count} ${count === 1 ? 'commit' : 'commits'}`;
          const level = Math.ceil(count / max * 4);
          return <span key={time} title={label} className={'min-h-5 rounded ' + tones[level]}><span className="sr-only">{label}</span></span>;
        })}
      </div>
      <p className="mt-3 text-xs text-surface-600">{sum} {sum === 1 ? 'commit' : 'commits'} in the displayed weeks</p>
    </section>
  );
}

ContributionCalendar.propTypes = { commits: PropTypes.array, fetchedAt: PropTypes.string };
