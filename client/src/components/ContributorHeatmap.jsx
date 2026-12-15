import PropTypes from 'prop-types';

const dayLabel = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });

function getCellColors(count) {
  if (count === 0) return 'bg-surface-100 text-surface-600';
  if (count <= 2) return 'bg-brand-100 text-brand-800';
  return 'bg-brand-action text-white';
}

function ContributorHeatmap({ contributors = [] }) {
  const contributorsList = contributors ?? [];
  const dates = [...new Set(contributorsList.flatMap(person => Object.keys(person.commitsByDay || {})))].sort().slice(-7);
  const rows = contributorsList
    .map(person => ({ ...person, weeklyCommits: dates.reduce((total, date) => total + (person.commitsByDay?.[date] || 0), 0) }))
    .sort((a, b) => b.weeklyCommits - a.weeklyCommits || b.totalCommits - a.totalCommits)
    .slice(0, 15);

  return (
    <section className="premium-card min-w-0 p-4 sm:p-5" aria-label="Contributor activity">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="section-title">Contributor activity</h2>
        <p className="text-xs text-surface-500">Last 7 days · UTC</p>
      </div>
      {dates.length === 0 ? (
        <p className="py-5 text-sm text-surface-600">No contributor activity yet.</p>
      ) : (
        <div tabIndex={0} role="region" aria-label="Daily commits by contributor" className="max-w-full overflow-x-auto rounded-md">
          <table className="w-full min-w-[20rem] border-separate border-spacing-x-1 border-spacing-y-1.5 text-xs tabular-nums">
            <caption className="sr-only">Commit counts by contributor and day</caption>
            <thead className="text-surface-600">
              <tr>
                <th scope="col" className="py-1 text-left font-medium">Contributor</th>
                {dates.map(date => {
                  const day = new Date(date + 'T00:00:00Z');
                  return <th key={date} scope="col" className="min-w-7 font-medium" title={fullDate.format(day)}>{dayLabel.format(day)}</th>;
                })}
                <th scope="col" className="pl-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(person => (
                <tr key={person.login}>
                  <th scope="row" className="max-w-[7.5rem] text-left font-semibold">
                    <div className="flex items-center gap-1.5">
                      <span className="avatar hidden h-6 w-6 shrink-0 text-[10px] sm:flex">
                        {person.avatarUrl ? <img src={person.avatarUrl} alt="" className="h-full w-full object-cover" /> : person.login.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="truncate" title={person.login}>{person.login}</span>
                    </div>
                  </th>
                  {dates.map(date => {
                    const count = person.commitsByDay?.[date] || 0;
                    return <td key={date} className={'rounded-md py-1.5 text-center font-medium ' + getCellColors(count)}>{count}</td>;
                  })}
                  <td className="pl-2 text-right font-semibold text-surface-800">{person.weeklyCommits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length < contributorsList.length && <p className="mt-3 text-xs text-surface-500">Showing the {rows.length} most active of {contributorsList.length} contributors.</p>}
    </section>
  );
}

ContributorHeatmap.propTypes = {
  contributors: PropTypes.array,
};

export default ContributorHeatmap;
