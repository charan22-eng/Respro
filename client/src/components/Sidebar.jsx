import { useId } from 'react';
import PropTypes from 'prop-types';
import logo from '../../favicon.svg';
import Dialog from './Dialog';
import GitHubIcon from './GitHubIcon';
import { githubLoginUrl } from '../utils/api';

const navigation = [
  {
    id: 'overview',
    label: 'Overview',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
      </svg>
    )
  },
  {
    id: 'insights',
    label: 'Insights',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    )
  },
  {
    id: 'activity',
    label: 'Activity',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <g strokeWidth="1.7"><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="6" r="3" /><path d="M6 9v6m0 0c7 0 12 0 12-6" /></g>
      </svg>
    )
  },
  {
    id: 'collaboration',
    label: 'Collaboration',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    )
  },
  {
    id: 'team',
    label: 'Team operations',
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 7h18M3 12h12M3 17h6m8-2 2 2 3-4" />
      </svg>
    ),
  },
  {
    id: 'tasks',
    label: 'Tasks',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
      </svg>
    )
  },
  {
    id: 'assistant',
    label: 'Ask respro',
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-2.9-.4-4.1-1L3 21l1.6-4.6A8.5 8.5 0 1 1 21 12Z" />
      </svg>
    ),
  },
];

const quickViews = ['overview', 'activity', 'team', 'tasks'];

function AccountControl({ user, onLogout, collapsed }) {
  if (!user) return (
    <a href={githubLoginUrl()} className={'btn-secondary w-full ' + (collapsed ? 'px-2' : '')} aria-label="Sign in with GitHub" title="Sign in with GitHub">
      <GitHubIcon />
      {!collapsed && <span>Sign in with GitHub</span>}
    </a>
  );

  return (
    <div className={'flex items-center gap-2 ' + (collapsed ? 'flex-col' : '')}>
      <span className="avatar shrink-0">
        {user.avatar_url ? <img src={user.avatar_url} alt="" className="h-full w-full object-cover" /> : user.login.slice(0, 1).toUpperCase()}
      </span>
      {!collapsed && <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{user.name || user.login}</p>
        {user.name && <p className="truncate text-xs opacity-80">@{user.login}</p>}
      </div>}
      <button type="button" onClick={onLogout} className="icon-button h-9 w-9" title="Sign out" aria-label="Sign out">
        <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
        </svg>
      </button>
    </div>
  );
}

function NavigationItems({ activeView, onViewChange, collapsed, mobile, rail }) {
  const workspaceViews = ['overview', 'activity', 'insights', 'collaboration', 'team', 'tasks'];
  if (!rail) workspaceViews.push('assistant');
  return (mobile ? quickViews : workspaceViews).map(id => {
    const { icon, label } = navigation.find(item => item.id === id);
    const active = activeView === id;
    const selected = 'bg-surface-paper text-brand-800 ring-1 ring-inset ring-surface-200';
    const idle = 'text-surface-700 hover:bg-surface-100 hover:text-surface-900';
    const classes = mobile ? 'flex-col justify-center gap-1 px-1 text-[11px] sm:text-xs ' : 'w-full gap-2.5 px-3 text-sm ' + (collapsed ? 'justify-center ' : '');
    return (
      <button
        key={id}
        type="button"
        title={label}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        onClick={() => onViewChange(id)}
        className={'flex min-h-11 min-w-0 items-center rounded-lg font-medium lg:min-h-10 ' + classes + (active ? selected : idle)}
      >
        <span aria-hidden="true" className="inline-flex shrink-0 [&>svg]:h-[17px] [&>svg]:w-[17px]">{icon}</span>
        <span className={collapsed ? 'sr-only' : 'truncate'}>{mobile && id === 'team' ? 'Team' : label}</span>
      </button>
    );
  });
}

function Sidebar({ activeView, onViewChange, repoData, user, onLogout, collapsed, onToggleCollapse, onLogoClick, onSwitchRepository }) {
  const { name, owner, fullName } = repoData.meta;
  const width = collapsed ? 'w-[4.5rem]' : 'w-[14rem]';

  return (
    <aside className={'workspace-rail sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-surface-200 bg-surface-rail text-surface-900 lg:flex ' + width}>
      <div className={'flex items-center justify-between gap-1 ' + (collapsed ? 'flex-col px-2 py-2' : 'min-h-16 px-4')}>
        <button type="button" onClick={onLogoClick} aria-label="respro home" className="wordmark min-h-11 rounded-lg">
          <img src={logo} alt="" className="h-8 w-8 shrink-0" />
          {!collapsed && <span>respro</span>}
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="icon-button h-8 w-8"
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
          aria-controls="workspace-navigation"
          title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        >
          <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <rect x="3" y="4" width="18" height="16" rx="2" strokeWidth={1.6} />
            <path d="M9 4v16" strokeWidth={1.6} />
          </svg>
        </button>
      </div>

      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onSwitchRepository}
        title={fullName || owner + '/' + name}
        aria-label="Switch repository"
        className={'flex min-h-12 items-center gap-2 rounded-lg border border-surface-200 bg-surface-paper text-left hover:border-surface-300 ' + (collapsed ? 'mx-2 justify-center px-2' : 'mx-3 mt-4 px-3')}
      >
        {collapsed && <GitHubIcon className="h-[17px] w-[17px] shrink-0" />}
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 py-2.5">
              <span className="block truncate text-xs text-surface-600">{owner}</span>
              <span className="mt-0.5 block break-words text-sm font-semibold">{name}</span>
            </span>
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0 text-surface-600" stroke="currentColor" strokeWidth="1.5"><path d="m4 6 4 4 4-4" /></svg>
          </>
        )}
      </button>

      <nav id="workspace-navigation" aria-label="Workspace" className={'mt-4 min-w-0 space-y-1 overflow-y-auto py-1 ' + (collapsed ? 'px-2' : 'px-3')}>
        <NavigationItems activeView={activeView} onViewChange={onViewChange} collapsed={collapsed} rail />
      </nav>

      <div className="mt-auto p-4">
        {user && !collapsed && <p className="status-dot mb-2 flex items-center gap-2 text-xs text-surface-600 before:text-success-600">GitHub connected</p>}
        <div className="border-t border-surface-200 pt-3">
        <AccountControl user={user} onLogout={onLogout} collapsed={collapsed} />
        </div>
      </div>
    </aside>
  );
}

export function MobileNavigation(props) {
  return (
    <nav aria-label="Quick navigation" className="workspace-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-surface-200 bg-surface-paper lg:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-4 gap-2 px-4 py-2"><NavigationItems {...props} mobile /></div>
    </nav>
  );
}

export function MobileWorkspaceMenu({ activeView, onViewChange, fullName, onSwitchRepository, onClose, user, onLogout, themeControl, onRefresh, refreshing }) {
  const titleId = useId();
  return (
    <Dialog titleId={titleId} onClose={onClose} className="max-w-sm">
      <div className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-4">
        <header className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="card-title">Workspace views</h2>
            <p className="mt-1 break-all font-mono text-xs text-surface-600">{fullName}</p>
          </div>
          <button className="btn-ghost" type="button" onClick={onClose}>Close</button>
        </header>
        <nav aria-label="Workspace menu" className="space-y-1"><NavigationItems activeView={activeView} onViewChange={onViewChange} /></nav>
        <div className="mt-4 space-y-3 border-t border-surface-200 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary flex-1" onClick={onSwitchRepository}>Switch repository</button>
            <button type="button" className="btn-secondary flex-1" onClick={onRefresh} disabled={refreshing}>Refresh</button>
            {themeControl}
          </div>
          <AccountControl user={user} onLogout={onLogout} />
        </div>
      </div>
    </Dialog>
  );
}

const navigationProps = { activeView: PropTypes.string.isRequired, onViewChange: PropTypes.func.isRequired };
AccountControl.propTypes = { user: PropTypes.object, onLogout: PropTypes.func.isRequired, collapsed: PropTypes.bool };
NavigationItems.propTypes = { ...navigationProps, collapsed: PropTypes.bool, mobile: PropTypes.bool, rail: PropTypes.bool };
MobileNavigation.propTypes = navigationProps;
MobileWorkspaceMenu.propTypes = {
  ...navigationProps, fullName: PropTypes.string.isRequired, onSwitchRepository: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired, user: PropTypes.object, onLogout: PropTypes.func.isRequired,
  themeControl: PropTypes.node, onRefresh: PropTypes.func.isRequired, refreshing: PropTypes.bool,
};

Sidebar.propTypes = {
  ...navigationProps,
  repoData: PropTypes.object.isRequired,
  user: PropTypes.object,
  onLogout: PropTypes.func.isRequired,
  collapsed: PropTypes.bool,
  onToggleCollapse: PropTypes.func.isRequired,
  onLogoClick: PropTypes.func.isRequired,
  onSwitchRepository: PropTypes.func.isRequired,
};

export default Sidebar;
