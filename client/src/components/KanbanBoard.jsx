import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DndContext, DragOverlay, closestCorners, KeyboardSensor, PointerSensor, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import TaskCard from './TaskCard';
import TaskModal from './TaskModal';
import DeadlineWarningBanner from './DeadlineWarningBanner';
import ContributorFlagBadge from './ContributorFlagBadge';
import Dialog from './Dialog';
import { getBoard, createTask, updateTask, deleteTask, moveTask } from '../utils/api';

const columns = [
  { id: 'todo', title: 'To do', dot: 'bg-surface-400' },
  { id: 'in_progress', title: 'In progress', dot: 'bg-brand-500' },
  { id: 'in_review', title: 'In review', dot: 'bg-plum-500' },
  { id: 'done', title: 'Done', dot: 'bg-success-500' },
];
const taskFilters = [['all', 'All tasks'], ['assigned', 'Assigned to me'], ['due', 'Due this week']];

function Column({ column, tasks, currentUser, onTaskClick }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });

  return (
    <section
      ref={setNodeRef}
      data-lane={column.id}
      aria-label={column.title}
      className={'min-h-[11rem] min-w-0 snap-start rounded-b-xl border-t-2 bg-surface-100 ' + (isOver ? 'border-brand-500 ring-2 ring-brand-300' : 'border-surface-400')}
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-surface-800">
          <span aria-hidden="true" className={'h-2 w-2 shrink-0 rounded-full ' + column.dot} />
          {column.title}
        </h3>
        <span className="rounded-full bg-surface-paper px-2 py-0.5 text-xs font-semibold text-surface-700">{tasks.length}</span>
      </div>
      <div className="space-y-2 px-2.5 pb-2.5">
        <SortableContext items={tasks.map(task => task.id)} strategy={verticalListSortingStrategy}>
          {tasks.map(task => <TaskCard key={task.id} task={task} onClick={onTaskClick} currentUser={currentUser} />)}
        </SortableContext>
        {!tasks.length && <p className="rounded-lg border border-dashed border-surface-300 px-2 py-5 text-center text-xs text-surface-600">No tasks</p>}
      </div>
    </section>
  );
}

function KanbanBoard({ owner, repo, currentUser, currentUserId, onClose, embedded = false, boardRefreshKey = 0, canAdmin = false }) {
  const titleId = useId();
  const queryClient = useQueryClient();
  const queryKey = ['board', owner, repo, currentUser];
  const [openTask, setOpenTask] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [filter, setFilter] = useState('all');
  const [activeLane, setActiveLane] = useState(columns[0].id);
  const lanesRef = useRef(null);
  const detailHeading = useRef(null);
  const taskInvoker = useRef(null);
  const inlineDetails = embedded && Boolean(openTask?.task);
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey,
    queryFn: () => getBoard(owner, repo),
    refetchInterval: 30000,
  });

  useEffect(() => {
    if (boardRefreshKey > 0) refetch();
  }, [boardRefreshKey, refetch]);

  useLayoutEffect(() => {
    if (inlineDetails) detailHeading.current?.focus();
    else if (taskInvoker.current) {
      taskInvoker.current.focus();
      taskInvoker.current = null;
    }
  }, [inlineDetails]);

  const invalidateBoard = () => queryClient.invalidateQueries({ queryKey });
  const saveMutation = useMutation({
    mutationFn: ({ taskId, values }) => taskId ? updateTask(owner, repo, taskId, values) : createTask(owner, repo, values),
    onSuccess: invalidateBoard,
  });
  const deleteMutation = useMutation({
    mutationFn: ({ taskId, version }) => deleteTask(owner, repo, taskId, version),
    onSuccess: invalidateBoard,
  });
  const moveMutation = useMutation({
    mutationFn: ({ taskId, column, version }) => moveTask(owner, repo, taskId, column, version),
    onMutate: async ({ taskId, column }) => {
      await queryClient.cancelQueries({ queryKey });
      const previousTask = queryClient.getQueryData(queryKey)?.board.tasks.find(task => task.id === taskId);
      queryClient.setQueryData(queryKey, previous => previous && ({
        ...previous,
        board: { ...previous.board, tasks: previous.board.tasks.map(task => task.id === taskId ? { ...task, column } : task) },
      }));
      return previousTask;
    },
    onError: (_error, { taskId }, previousTask) => {
      if (previousTask) {
        queryClient.setQueryData(queryKey, previous => previous && ({
          ...previous,
          board: { ...previous.board, tasks: previous.board.tasks.map(task => task.id === taskId ? previousTask : task) },
        }));
      }
    },
    onSettled: invalidateBoard,
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const tasks = data?.board?.tasks ?? [];
  const warnings = data?.warnings ?? [];
  const date = new Date();
  const monday = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  const weekStart = new Date(monday).toISOString().slice(0, 10);
  const weekEnd = new Date(monday + 6 * 86400000).toISOString().slice(0, 10);
  const visibleTasks = filter === 'all' ? tasks : filter === 'assigned' ? tasks.filter(task => task.assignee === currentUser)
    : tasks.filter(task => {
      const due = task.deadline?.slice(0, 10);
      return task.column !== 'done' && due >= weekStart && due <= weekEnd;
    });
  const assignees = [...new Set(tasks.map(task => task.assignee).filter(Boolean))];
  const activeTask = tasks.find(task => task.id === activeId);
  const detailColumn = columns.find(column => column.id === openTask?.task?.column);
  const showTaskDetails = task => {
    if (embedded) taskInvoker.current = document.activeElement;
    setOpenTask({ task });
  };
  const taskTitle = id => tasks.find(task => task.id === id)?.title || 'Task';
  const columnFor = id => {
    const columnId = tasks.find(task => task.id === id)?.column || id;
    return columns.find(column => column.id === columnId);
  };

  const handleDragEnd = ({ active, over }) => {
    setActiveId(null);
    if (!over || moveMutation.isPending) return;

    const task = tasks.find(task => task.id === active.id);
    const nextColumn = columnFor(over.id);
    if (task && nextColumn && task.column !== nextColumn.id) {
      moveMutation.mutate({ taskId: task.id, column: nextColumn.id, version: task.version });
    }
  };

  const openLane = laneId => {
    const row = lanesRef.current;
    const lane = row?.querySelector('[data-lane="' + laneId + '"]');
    if (lane) row.scrollLeft += lane.getBoundingClientRect().left - row.getBoundingClientRect().left;
    setActiveLane(laneId);
  };

  const trackLane = event => {
    const laneStrip = event.currentTarget;
    if (window.matchMedia('(min-width: 768px)').matches) return;
    const left = laneStrip.getBoundingClientRect().left;
    const lane = [...laneStrip.children].find(column => column.getBoundingClientRect().right > left + laneStrip.clientWidth / 2);
    if (lane?.dataset.lane) setActiveLane(lane.dataset.lane);
  };

  const taskEditor = openTask && (
    <TaskModal
      task={openTask.task}
      isCreating={!openTask.task}
      currentUser={currentUser}
      currentUserId={currentUserId}
      canAdmin={canAdmin}
      inline={inlineDetails}
      onClose={() => setOpenTask(null)}
      onSave={(values, version) => saveMutation.mutateAsync({ taskId: openTask.task?.id, values: { ...values, version } })}
      onDelete={(taskId, version) => deleteMutation.mutateAsync({ taskId, version })}
      onReloadTask={async taskId => {
        const result = await refetch({ throwOnError: true });
        const latest = result.data?.board?.tasks.find(task => task.id === taskId);
        if (!latest) throw new Error('This task was removed. Your draft is still available here.');
        return latest;
      }}
    />
  );

  const content = (<>
    <div hidden={inlineDetails} className={embedded ? 'min-w-0 space-y-3' : 'flex max-h-[calc(100dvh-1.75rem)] min-w-0 flex-col'}>
      {embedded && <div className="mb-5">
        <h1 className="page-title">Tasks</h1>
        <p className="mt-1.5 text-sm text-surface-600">Track repository work by owner, due date, and linked pull request.</p>
      </div>}
      <header className={'flex shrink-0 flex-wrap items-center justify-between gap-2 ' + (embedded ? '' : 'border-b border-surface-200 px-4 py-3')}>
        <h2 id={titleId} className={embedded ? 'sr-only' : 'section-title'}>Task board</h2>
        <nav aria-label="Task filters" className="view-tabs w-fit">
          {taskFilters.map(([id, label]) => <button key={id} type="button" className="view-tab px-2.5" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
        </nav>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => refetch()} disabled={isFetching} className="icon-button" aria-label="Refresh board" title="Refresh board">
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 4v5h5m11 11v-5h-5M4 9a8 8 0 0 1 14-3m2 9a8 8 0 0 1-14 3" />
            </svg>
          </button>
          <button type="button" onClick={() => setOpenTask({})} disabled={isLoading} className="btn-brand px-3">
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New task
          </button>
          {!embedded && (
            <button type="button" onClick={onClose} className="icon-button" aria-label="Close board">
              <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </div>
      </header>

      <div className={'min-h-0 ' + (embedded ? '' : 'overflow-y-auto px-4 py-3')}>
        {isLoading && <p role="status" className="empty-state text-sm text-surface-600">Loading the task board…</p>}
        {error && (
          <div className="empty-state">
            <p role="alert" className="mb-3 text-sm text-danger-700">{error.message}</p>
            <button type="button" onClick={() => refetch()} className="btn-secondary">Try again</button>
          </div>
        )}
        {data && (
          <>
            <DeadlineWarningBanner warnings={warnings} onTaskClick={id => {
              const task = tasks.find(item => item.id === id);
              if (task) showTaskDetails(task);
            }} />
            <nav aria-label="Task lanes" className="view-tabs mb-3 w-fit md:hidden">
              {columns.map(column => <button key={column.id} type="button" className="view-tab px-2 text-xs" aria-pressed={activeLane === column.id} onClick={() => openLane(column.id)}>{column.title}</button>)}
            </nav>
            {moveMutation.isError && <p role="alert" className="mb-3 rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-800">{moveMutation.error.message}</p>}
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              accessibility={{
                screenReaderInstructions: { draggable: 'Press Space to pick up a task. Use the arrow keys to choose a column. Press Space to drop or Escape to cancel.' },
                announcements: {
                  onDragStart: ({ active }) => 'Picked up ' + taskTitle(active.id) + '.',
                  onDragOver: ({ active, over }) => {
                    const column = columnFor(over?.id);
                    return column ? taskTitle(active.id) + ' is over ' + column.title + '.' : undefined;
                  },
                  onDragEnd: ({ active, over }) => {
                    const column = columnFor(over?.id);
                    return column ? 'Dropped ' + taskTitle(active.id) + ' in ' + column.title + '.' : 'Task returned to its original column.';
                  },
                  onDragCancel: () => 'Task move canceled.',
                },
              }}
              onDragStart={({ active }) => setActiveId(active.id)}
              onDragCancel={() => setActiveId(null)}
              onDragEnd={handleDragEnd}
            >
              <div ref={lanesRef} onScroll={trackLane} tabIndex={0} role="region" aria-label="Task board columns"
                className={'grid max-w-full auto-cols-[100%] grid-flow-col items-start gap-3 overflow-x-auto rounded-lg md:auto-cols-fr ' + (!activeId ? 'snap-x snap-mandatory md:snap-none' : '')}>
                {columns.map(column => (
                  <Column key={column.id} column={column} tasks={visibleTasks.filter(task => task.column === column.id)} currentUser={currentUser} onTaskClick={showTaskDetails} />
                ))}
              </div>
              <DragOverlay dropAnimation={null}>
                {activeTask && <div className="rounded-xl border border-brand-300 bg-surface-paper p-3 text-sm font-semibold shadow-elevated">{activeTask.title}</div>}
              </DragOverlay>
            </DndContext>
          </>
        )}
      </div>

      {data && (
        <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-surface-200 py-2.5 text-xs text-surface-600" aria-live="polite">
          <span className="font-semibold text-surface-900">{filter === 'all' ? tasks.length : visibleTasks.length + ' of ' + tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}</span>
          <span>{warnings.filter(warning => warning.deadlineStatus === 'overdue').length} overdue</span>
          <span>{warnings.filter(warning => warning.deadlineStatus === 'approaching').length} due soon</span>
          {assignees.slice(0, 3).map(username => <ContributorFlagBadge key={username} owner={owner} repo={repo} username={username} />)}
        </footer>
      )}

    </div>
    {inlineDetails ? <section className="space-y-4" onKeyDown={event => {
      if (event.key === 'Escape' && !saveMutation.isPending && !deleteMutation.isPending) setOpenTask(null);
    }}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 ref={detailHeading} tabIndex={-1} className="page-title scroll-mt-20">Task details</h1>
          <p className="mt-1.5 text-sm text-surface-600">Review this task’s workflow, deadline, and linked pull request.</p>
        </div>
        <button type="button" className="btn-secondary" disabled={saveMutation.isPending || deleteMutation.isPending} onClick={() => setOpenTask(null)}>Back to board</button>
      </header>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2 lg:gap-5">
        {detailColumn && <aside className="premium-card hidden space-y-3 p-5 lg:block" aria-label="Tasks in this lane">
          <h2 className="section-title">{detailColumn.title}</h2>
          <ul className="space-y-2">
            {tasks.filter(task => task.column === detailColumn.id).slice(0, 8).map(task => (
              <li key={task.id} className={'space-y-1 rounded-lg border p-3 ' + (task.id === openTask.task.id ? 'border-brand-400 bg-success-50' : 'border-surface-200')}>
                <p className="break-words text-sm font-semibold">{task.title}</p>
                {task.description && <p className="line-clamp-2 break-words text-xs leading-5 text-surface-600">{task.description}</p>}
                <p className="flex flex-wrap gap-x-2 font-mono text-[11px] text-surface-600">
                  {task.linkedPR && <span>PR #{task.linkedPR}</span>}{task.assignee && <span>@{task.assignee}</span>}
                </p>
              </li>
            ))}
          </ul>
        </aside>}
        {taskEditor}
      </div>
    </section> : taskEditor}
  </>);

  return embedded ? content : <Dialog titleId={titleId} onClose={onClose} className="max-w-6xl">{content}</Dialog>;
}

Column.propTypes = {
  column: PropTypes.object.isRequired,
  tasks: PropTypes.array.isRequired,
  currentUser: PropTypes.string.isRequired,
  onTaskClick: PropTypes.func.isRequired,
};

KanbanBoard.propTypes = {
  owner: PropTypes.string.isRequired,
  repo: PropTypes.string.isRequired,
  currentUser: PropTypes.string.isRequired,
  currentUserId: PropTypes.string,
  onClose: PropTypes.func,
  embedded: PropTypes.bool,
  boardRefreshKey: PropTypes.number,
  canAdmin: PropTypes.bool,
};

export default KanbanBoard;
