import PropTypes from 'prop-types';
import GitHubIcon from '../components/GitHubIcon';
import KanbanBoard from '../components/KanbanBoard';
import { githubLoginUrl } from '../utils/api';

function TasksPage({ repoData, user, boardRefreshKey, canUseWorkspace, canAdmin }) {
  const { meta } = repoData;

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      {!canUseWorkspace && <div>
        <h1 className="page-title">Tasks</h1>
        <p className="mt-1.5 break-words text-sm text-surface-600">Track repository work by owner, due date, and linked pull request.</p>
      </div>}
      {canUseWorkspace ? (
        <KanbanBoard owner={meta.owner} repo={meta.name} currentUser={user.login} currentUserId={user.id} embedded boardRefreshKey={boardRefreshKey} canAdmin={canAdmin} />
      ) : (
        <section className="premium-card flex flex-col items-start gap-4 p-5 sm:p-7">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100 text-brand-800">
            <GitHubIcon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="section-title">{user ? 'Repository access required' : 'Sign in to open the task board'}</h2>
            <p className="mt-1.5 max-w-md text-sm leading-6 text-surface-600">
              Connect GitHub to create tasks, track deadlines, and move work through the board.
            </p>
          </div>
          {!user && <a href={githubLoginUrl()} className="btn-primary">
            <GitHubIcon />
            Sign in with GitHub
          </a>}
        </section>
      )}
    </div>
  );
}

TasksPage.propTypes = {
  repoData: PropTypes.object.isRequired,
  user: PropTypes.object,
  boardRefreshKey: PropTypes.number,
  canUseWorkspace: PropTypes.bool,
  canAdmin: PropTypes.bool,
};

export default TasksPage;
