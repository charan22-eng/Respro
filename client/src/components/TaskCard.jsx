import PropTypes from 'prop-types';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

const priorityColors = {
  critical: 'bg-danger-100 text-danger-800',
  high: 'bg-warning-100 text-warning-800',
  medium: 'bg-brand-100 text-brand-800',
  low: 'bg-surface-100 text-surface-700',
};

function formatDeadline(task) {
  if (!task.deadline) return 'No deadline';
  const date = new Date(task.deadline.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return 'No deadline';

  const label = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return task.deadlineStatus === 'overdue' ? label + ' · Overdue' : label;
}

function TaskCard({ task, onClick, currentUser }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  const isOwner = currentUser === task.createdBy;
  const deadlineColor = task.deadlineStatus === 'overdue' ? 'text-danger-700' : task.deadlineStatus === 'approaching' ? 'text-warning-700' : 'text-surface-600';

  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
      className={'relative min-w-0 rounded-xl border bg-surface-paper p-3 hover:border-brand-400 focus-within:border-brand-500 ' + (task.flagged ? 'border-danger-300' : 'border-surface-200')}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className={'status-badge status-dot capitalize ' + (priorityColors[task.priority] || priorityColors.medium)}>{task.priority || 'medium'}</span>
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          className="relative z-10 flex h-8 w-8 touch-none cursor-grab items-center justify-center rounded-md text-surface-600 hover:bg-surface-100 active:cursor-grabbing"
          aria-label={'Move task ' + task.title}
          title="Drag to move, or press Space and use the arrow keys"
        >
          <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 16 16" fill="currentColor">
            <circle cx="6" cy="4" r="1" /><circle cx="10" cy="4" r="1" />
            <circle cx="6" cy="8" r="1" /><circle cx="10" cy="8" r="1" />
            <circle cx="6" cy="12" r="1" /><circle cx="10" cy="12" r="1" />
          </svg>
        </button>
      </div>
      <h4>
        <button type="button" onClick={() => onClick(task)} className="line-clamp-2 break-words rounded text-left text-sm font-semibold leading-5 after:absolute after:inset-0">
          {task.title}
        </button>
      </h4>
      {task.description && <p className="mt-1 line-clamp-2 break-words text-xs leading-5 text-surface-600">{task.description}</p>}
      {task.labels?.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {task.labels.slice(0, 3).map((label, index) => <span key={index} className="chip break-all">{label}</span>)}
          {task.labels.length > 3 && <span className="text-xs text-surface-500">+{task.labels.length - 3}</span>}
        </div>
      )}
      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
        {task.linkedPR && <span className="font-mono text-[11px] text-plum-700" title={'Linked pull request #' + task.linkedPR}>#{task.linkedPR}</span>}
        {task.assignee && (
          <span className="min-w-0 max-w-full truncate text-surface-600" title={'Assigned to ' + task.assignee}>
            <span aria-hidden="true">{task.assignee}</span>
            <span className="sr-only">Assigned to {isOwner ? 'you' : task.assignee}</span>
          </span>
        )}
        <span className={'ml-auto font-medium ' + deadlineColor}>{formatDeadline(task)}</span>
      </div>
    </article>
  );
}

TaskCard.propTypes = {
  task: PropTypes.object.isRequired,
  onClick: PropTypes.func.isRequired,
  currentUser: PropTypes.string.isRequired,
};

export default TaskCard;
