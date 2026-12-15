import PropTypes from 'prop-types';

function DeadlineWarningBanner({ warnings = [], onTaskClick }) {
  if (!warnings?.length) return null;

  const groups = [
    { status: 'overdue', label: 'Overdue', tone: 'border-danger-200 bg-danger-100 text-danger-800' },
    { status: 'approaching', label: 'Due soon', tone: 'border-warning-200 bg-warning-100 text-warning-800' },
  ];

  return (
    <div className="my-3 grid gap-2 sm:grid-cols-2">
      {groups.map(({ status, label, tone }) => {
        const tasks = warnings.filter(warning => warning.deadlineStatus === status);
        if (!tasks.length) return null;

        return (
          <section key={status} aria-label={label} className={'min-w-0 rounded-xl border px-3 py-2.5 ' + tone}>
            <h3 className="status-dot flex items-center gap-1.5 font-mono text-[11px]">{tasks.length} {label.toLowerCase()}</h3>
            <ul className="mt-1 space-y-1">
              {tasks.slice(0, 3).map(task => (
                <li key={task.taskId}>
                  <button type="button" onClick={() => onTaskClick(task.taskId)} className="w-full break-words rounded py-1 text-left text-sm hover:underline">
                    <span className="font-semibold">{task.title}</span>
                    <span className="ml-1.5 text-xs">
                      · {status === 'overdue' ? Math.abs(task.daysRemaining) + 'd overdue' : task.daysRemaining === 0 ? 'Today' : task.daysRemaining + 'd left'} · @{task.assignee}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {tasks.length > 3 && <p className="mt-1 text-xs">{tasks.length - 3} more</p>}
          </section>
        );
      })}
    </div>
  );
}

DeadlineWarningBanner.propTypes = {
  warnings: PropTypes.array,
  onTaskClick: PropTypes.func.isRequired,
};

export default DeadlineWarningBanner;
