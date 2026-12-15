import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Sidebar, { MobileNavigation, MobileWorkspaceMenu } from './components/Sidebar';
import LandingPage, { LandingHeader } from './pages/LandingPage';
import OverviewPage from './pages/OverviewPage';
import InsightsPage from './pages/InsightsPage';
import CollaborationPage from './pages/CollaborationPage';
import LiveEventToast from './components/LiveEventToast';
import LoadingState from './components/LoadingState';
import ErrorDisplay from './components/ErrorDisplay';
import RepoInput from './components/RepoInput';
import Dialog from './components/Dialog';
import ThemeToggle from './components/ThemeToggle';
import GitHubIcon from './components/GitHubIcon';
import { RepositorySync } from './components/RepositoryStatus';
import { fetchPulseData, getAuthUser, getSnapshot, githubLoginUrl, logout, subscribeToUpdates } from './utils/api';
import { isSyncActive, repositoryTime } from './utils/repositoryStatus';
import { useTheme } from './utils/theme';
import { useWorkspaceReport } from './utils/workspace';
import logo from '../favicon.svg';

const ActivityPage = lazy(() => import('./pages/ActivityPage'));
const TasksPage = lazy(() => import('./pages/TasksPage'));
const TeamOperationsPage = lazy(() => import('./pages/TeamOperationsPage'));
const ChatPanel = lazy(() => import('./components/ChatPanel'));

const views = new Set(['overview', 'insights', 'activity', 'collaboration', 'tasks', 'team', 'assistant']);

function updateLocation(repo, view) {
  const query = new URLSearchParams();
  if (repo) {
    query.set('repo', repo);
    if (view !== 'overview') query.set('view', view);
  }
  window.history.replaceState(null, '', '/' + (query.size ? '?' + query : ''));
}

function App() {
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();
  const themeControl = <ThemeToggle theme={theme} onToggle={toggleTheme} />;
  const [pulseData, setPulseData] = useState(null);
  const [user, setUser] = useState(null);
  const [installUrl, setInstallUrl] = useState(null);
  const [teamRefreshKey, setTeamRefreshKey] = useState(0);
  const [liveStatus, setLiveStatus] = useState('connecting');
  const initialNavigation = useRef(new URLSearchParams(window.location.search));
  const [liveEvents, setLiveEvents] = useState([]);
  const [playbookRefreshKey, setPlaybookRefreshKey] = useState(0);
  const [boardRefreshKey, setBoardRefreshKey] = useState(0);
  const [activeView, setActiveView] = useState('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [openPanel, setOpenPanel] = useState(null);
  const [analyzerSha, setAnalyzerSha] = useState('');
  const [assistantDraft, setAssistantDraft] = useState(null);
  const [accountError, setAccountError] = useState('');
  const pendingStatus = useRef(false);
  const currentView = useRef(activeView);
  currentView.current = activeView;

  const repoData = pulseData?.repoData || (pulseData?.meta ? pulseData : null);
  const owner = repoData?.meta?.owner;
  const repo = repoData?.meta?.name;
  const repoKey = owner + '/' + repo;
  const workspaceKey = pulseData?.repository?.key || repoKey;
  const canUseWorkspace = Boolean(user && ['member', 'editor', 'admin'].includes(pulseData?.repository?.role));
  const hasSnapshot = Boolean(repoData) && pulseData.snapshotAvailable !== false;
  pendingStatus.current = !hasSnapshot || isSyncActive(pulseData?.syncStatus) || Boolean(pulseData?.aiPending);
  const needsWorkspace = canUseWorkspace && hasSnapshot && ['overview', 'team', 'insights'].includes(activeView);
  const workspace = useWorkspaceReport({ owner, repo, workspaceKey, userId: user?.id, enabled: needsWorkspace, refreshKey: teamRefreshKey });
  const workspaceData = canUseWorkspace && !workspace.isError ? workspace.data : undefined;

  const pulseMutation = useMutation({
    mutationFn: ({ repoUrl, forceRefresh }) => fetchPulseData(repoUrl, forceRefresh),
  });
  const { mutate } = pulseMutation;

  useEffect(() => {
    let active = true;
    const initial = initialNavigation.current;
    const repo = initial.get('repo');
    const view = views.has(initial.get('view')) ? initial.get('view') : 'overview';
    if (initial.has('auth_error')) {
      setAccountError('GitHub sign-in did not finish. Please try again.');
      updateLocation(repo, view);
    }

    getAuthUser().then(data => {
      if (!active) return;
      setUser(data.user);
      setInstallUrl(data.installUrl);
      if (repo) {
        mutate({ repoUrl: repo, forceRefresh: false }, {
          onSuccess(result) {
            setPulseData(result);
            setActiveView(view);
            updateLocation(result.repoData.meta.fullName, view);
          },
        });
      }
    }).catch(() => {
      if (active) setAccountError('The sign-in service is unavailable. You can still try opening a public repository.');
    });
    return () => { active = false; };
  }, [mutate]);

  useEffect(() => {
    if (!owner || !repo) return;
    const controller = new AbortController();
    let timer;
    let inFlight = false;
    let pendingRefresh = false;
    let connected = false;
    const refreshSnapshot = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (controller.signal.aborted) return;
        if (inFlight) {
          pendingRefresh = true;
          return;
        }
        inFlight = true;
        try {
          const data = await getSnapshot(owner, repo, controller.signal);
          if (!controller.signal.aborted) setPulseData(data);
        } catch (error) {
          if (!controller.signal.aborted && [401, 403, 404].includes(error.status)) {
            setPulseData(null);
            setAccountError(error.message);
          }
        } finally {
          inFlight = false;
          if (pendingRefresh) {
            pendingRefresh = false;
            refreshSnapshot();
          }
        }
      }, 400);
    };

    setLiveStatus('connecting');
    const unsubscribe = subscribeToUpdates(owner, repo, (type, data) => {
      if (type === 'connected') {
        connected = true;
        setLiveStatus('connected');
        refreshSnapshot();
      }
      if (type === 'error') {
        connected = false;
        setLiveStatus('disconnected');
        refreshSnapshot();
      }
      if (['repository_synced', 'summary'].includes(type) || (type === 'job_status' && ['sync', 'summary'].includes(data.kind))) {
        refreshSnapshot();
        if (type === 'repository_synced') setPlaybookRefreshKey(key => key + 1);
      }
      if (['team_updated', 'job_status', 'repository_synced'].includes(type)) setTeamRefreshKey(key => key + 1);
      if (['board_task_moved', 'board_updated'].includes(type)) setBoardRefreshKey(key => key + 1);
      if (['playbook_updated', 'commit_analyzed'].includes(type) || (type === 'job_status' && ['analysis', 'repository-analysis'].includes(data.kind))) {
        setPlaybookRefreshKey(key => key + 1);
      }
      if (type === 'new_event' && data.commitId) {
        setLiveEvents(events => events.some(event => event.id === data.commitId) ? events : [...events, { ...data, id: data.commitId }]);
      }
    }, { after: pulseData?.eventCursor });
    const fallback = setInterval(() => {
      if (!connected && pendingStatus.current) refreshSnapshot();
    }, 8000);

    return () => {
      clearTimeout(timer);
      clearInterval(fallback);
      controller.abort();
      unsubscribe();
    };
    // Reconnect only when the selected repository or access scope changes.
  }, [owner, repo, workspaceKey]);

  const clearRepoView = () => {
    setLiveEvents([]);
    setAnalyzerSha('');
    setAssistantDraft(null);
    setActiveView('overview');
    window.scrollTo(0, 0);
  };

  const loadRepo = (repoUrl, forceRefresh = false) => {
    if (!repoUrl) return;
    setAccountError('');
    mutate({ repoUrl, forceRefresh }, {
      onSuccess(data) {
        const next = data.repoData.meta;
        const newRepo = next.owner !== owner || next.name !== repo;
        if (newRepo) clearRepoView();
        setPulseData(data);
        updateLocation(next.fullName, newRepo ? 'overview' : currentView.current);
      },
    });
  };

  const retry = () => loadRepo(pulseMutation.variables?.repoUrl, pulseMutation.variables?.forceRefresh);

  const reset = () => {
    setOpenPanel(null);
    pulseMutation.reset();
    setPulseData(null);
    updateLocation();
    setAccountError('');
    clearRepoView();
  };

  const handleLogout = async () => {
    setAccountError('');
    try {
      const result = await logout();
      if (!result.success) throw new Error(result.error);
      queryClient.clear();
      setUser(null);
      reset();
    } catch {
      setAccountError('Could not sign out. Try again.');
    }
  };

  const handleAnalyzeCommit = useCallback((sha) => {
    setAnalyzerSha(sha);
    setActiveView('activity');
    updateLocation(repoKey, 'activity');
  }, [repoKey]);

  const dismissLiveEvent = useCallback((id) => {
    setLiveEvents(prev => prev.filter(event => event.id !== id));
  }, []);

  const handleViewChange = (view) => {
    setOpenPanel(null);
    if (view === activeView) return;
    setAnalyzerSha('');
    setActiveView(view);
    updateLocation(repoKey, view);
    window.scrollTo(0, 0);
  };

  const renderPage = () => {
    switch (activeView) {
      case 'insights':
        return <InsightsPage repoData={repoData} deliveryMetrics={workspaceData?.metrics} />;
      case 'activity':
        return <ActivityPage repoData={repoData} playbookRefreshKey={playbookRefreshKey} onAnalyzeCommit={canUseWorkspace ? handleAnalyzeCommit : undefined}
          initialAnalyzerSha={analyzerSha} canAnalyze={canUseWorkspace} user={user}
          onAskCommit={sha => { setAssistantDraft({ sha }); handleViewChange('assistant'); }} />;
      case 'collaboration':
        return <CollaborationPage repoData={repoData} workspaceKey={workspaceKey} onAnalyzeCommit={canUseWorkspace ? handleAnalyzeCommit : undefined}
          playbookRefreshKey={playbookRefreshKey + teamRefreshKey} canReview={canUseWorkspace && ['admin', 'editor'].includes(pulseData.repository.role)}
          onOpenQueue={canUseWorkspace ? () => handleViewChange('team') : undefined} />;
      case 'tasks':
        return <TasksPage repoData={repoData} user={user} canUseWorkspace={canUseWorkspace} canAdmin={pulseData?.repository?.role === 'admin'} boardRefreshKey={boardRefreshKey} />;
      case 'team':
        return <TeamOperationsPage owner={owner} repo={repo} user={user} permitted={canUseWorkspace} installUrl={installUrl} query={workspace}
          onOpenCollisions={() => handleViewChange('collaboration')} />;
      case 'assistant':
        return null;
      default:
        return <OverviewPage repoData={repoData} summary={pulseData.summary} summaryError={pulseData.summaryError} aiPending={pulseData.aiPending}
          workspace={workspaceData} forecastLoading={needsWorkspace && workspace.isPending} onAnalyzeCommit={canUseWorkspace ? handleAnalyzeCommit : undefined}
          onViewChange={handleViewChange} syncStatus={syncStatus} syncState={pulseData.syncStatus} />;
    }
  };

  const isLoading = pulseMutation.isPending;
  const isError = pulseMutation.isError;
  const fullName = repoData?.meta?.fullName || repoKey;
  const snapshotTime = repositoryTime(repoData?.fetchedAt);
  const chooseRepository = () => setOpenPanel('repository');
  const refreshRepository = () => loadRepo(fullName, true);
  const syncStatus = repoData && <RepositorySync pulse={pulseData} hasSnapshot={hasSnapshot} onChooseRepository={chooseRepository}
    onOpenActivity={activeView === 'activity' ? undefined : () => handleViewChange('activity')} onRetry={refreshRepository} />;
  const repositoryAccessAction = pulseMutation.error?.data?.code === 'INSTALLATION_REQUIRED' && installUrl
    ? <a className="btn-primary" href={installUrl}>Install the GitHub App</a>
    : [401, 403, 404].includes(pulseMutation.error?.status) && !user
      ? <a className="btn-secondary" href={githubLoginUrl()}>Sign in with GitHub</a> : null;

  return (
    <div className="min-h-screen">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-surface-paper focus:px-4 focus:py-3">
        Skip to main content
      </a>

      {!repoData && <button type="button" className="btn-primary fixed bottom-5 right-4 z-30 shadow-card-hover sm:right-7"
        aria-haspopup="dialog" onClick={() => setOpenPanel('help')}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2Z"/><path d="M7 9h10M7 13h6"/>
        </svg>
        Ask respro
      </button>}
      {!repoData && openPanel === 'help' && <Dialog drawer titleId="respro-guide-title" onClose={() => setOpenPanel(null)}>
        <div className="h-full space-y-5 overflow-y-auto p-4 sm:p-6">
          <header className="flex items-center justify-between">
            <h2 id="respro-guide-title" className="page-title">Ask respro</h2>
            <button className="btn-ghost" type="button" onClick={() => setOpenPanel(null)}>Close</button>
          </header>
          <Suspense fallback={<p role="status">Loading the guide…</p>}><ChatPanel active /></Suspense>
          <p className="text-sm leading-6 text-surface-600">For questions about code or recent changes, open a repository and select Ask respro in its workspace.</p>
        </div>
      </Dialog>}

      {!repoData && !isLoading && !isError && <LandingPage user={user} onSubmit={loadRepo} isLoading={isLoading} installUrl={installUrl} accountError={accountError} themeControl={themeControl} />}

      {!repoData && (isLoading || isError) && (
        <>
          <LandingHeader user={user} themeControl={themeControl} />
          <main id="main-content" tabIndex={-1} className="flex min-h-[calc(100dvh-3.5rem)] items-start justify-center px-4 py-10 sm:py-16">
          {isLoading ? <LoadingState /> : <ErrorDisplay error={pulseMutation.error} onRetry={retry} onReset={reset} recoveryAction={repositoryAccessAction} />}
          </main>
        </>
      )}

      {repoData && (
        <div className="min-h-screen lg:flex lg:items-start">
          <Sidebar
            activeView={activeView}
            onViewChange={handleViewChange}
            repoData={repoData}
            user={user}
            onLogout={handleLogout}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed(value => !value)}
            onLogoClick={reset}
            onSwitchRepository={chooseRepository}
          />

          <div className="min-w-0 flex-1">
            <header className="workspace-topbar sticky top-0 z-30 border-b border-surface-200 text-surface-900">
              <div className="mx-auto flex min-h-16 max-w-[92rem] items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
                <div className="flex min-w-0 items-center gap-3 lg:hidden">
                  <button type="button" className="wordmark min-h-11 shrink-0 rounded-lg" onClick={reset} aria-label="respro home">
                    <img src={logo} className="h-8 w-8" alt="" />
                    <span>respro</span>
                  </button>
                  <button type="button" title={fullName} aria-label="Switch repository" className="min-h-11 truncate text-left text-xs font-medium text-surface-700" onClick={chooseRepository}>{repo}</button>
                </div>
                <div className="hidden min-w-0 items-center gap-3 lg:flex">
                  <a className="flex min-h-11 min-w-0 items-center gap-2 rounded text-sm font-semibold hover:underline" href={repoData.meta.htmlUrl || 'https://github.com/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo)} target="_blank" rel="noreferrer" title={fullName}>
                    <GitHubIcon className="h-5 w-5 shrink-0" /> <span className="truncate">{fullName}</span>
                  </a>
                  {repoData.meta.defaultBranch && <>
                    <span className="text-surface-500" aria-hidden="true">/</span>
                    <span title={repoData.meta.defaultBranch} className="status-badge status-dot max-w-[10rem] shrink-0 bg-surface-100 text-surface-700"><span className="truncate">{repoData.meta.defaultBranch}</span></span>
                  </>}
                </div>
                <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                  {hasSnapshot && snapshotTime && <p className="mr-2 hidden font-mono text-[11px] text-surface-600 xl:block">
                    {pulseData.syncStatus === 'retry' ? 'Sync paused' : 'Synced ' + snapshotTime}
                  </p>}
                  <button
                    type="button"
                    onClick={refreshRepository}
                    disabled={isLoading}
                    className="btn-ghost hidden lg:inline-flex"
                    aria-label="Refresh repository data"
                    title="Refresh repository data"
                  >
                    <svg aria-hidden="true" className={'h-4 w-4 ' + (isLoading ? 'animate-spin' : '')} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 4v5h.582m15.356 2A8.001 8.001 0 0 0 4.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 0 1-15.357-2m15.357 2H15" />
                    </svg>
                    Refresh
                  </button>
                  {hasSnapshot && <button type="button" className={'btn-secondary hidden lg:inline-flex ' + (activeView === 'assistant' ? 'border-brand-300 bg-brand-100 text-brand-800' : '')} aria-current={activeView === 'assistant' ? 'page' : undefined} onClick={() => handleViewChange('assistant')}>Ask respro</button>}
                  <div className="hidden lg:block">{themeControl}</div>
                  <button type="button" className="btn-secondary lg:hidden" aria-haspopup="dialog" onClick={() => setOpenPanel('menu')}>Menu</button>
                </div>
              </div>
            </header>

            <main id="main-content" tabIndex={-1} className="workspace-content mx-auto max-w-[92rem] space-y-4 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pb-10 lg:pt-7">
              {isLoading && <p role="status" className="text-sm text-surface-600">Requesting a GitHub sync…</p>}
              {isError && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-200 bg-danger-50 p-3 sm:px-4">
                  <p role="alert" className="break-words text-sm text-danger-800">{pulseMutation.error.message}</p>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={retry} className="btn-secondary">Try again</button>
                    <button type="button" onClick={() => pulseMutation.reset()} className="btn-ghost">Dismiss</button>
                  </div>
                </div>
              )}
              {accountError && <p role="alert" className="mb-5 rounded-xl bg-danger-50 p-3 text-sm text-danger-800">{accountError}</p>}
              {(!hasSnapshot || activeView !== 'overview') && syncStatus}
              {liveStatus === 'disconnected' && <p role="status" className="text-xs text-surface-600">Reconnecting live updates…</p>}
              {hasSnapshot && <Suspense fallback={<p role="status" className="text-sm text-surface-600">Loading view…</p>}>
                <div key={workspaceKey}>{renderPage()}</div>
              </Suspense>}
              {hasSnapshot && (
                <Suspense fallback={activeView === 'assistant' ? <p role="status" className="text-sm text-surface-600">Loading Ask respro…</p> : null}>
                  <div hidden={activeView !== 'assistant'}>
                    <ChatPanel key={workspaceKey + ':' + canUseWorkspace} snapshotOnly={!canUseWorkspace} repoData={repoData} active={activeView === 'assistant'} draft={assistantDraft} />
                  </div>
                </Suspense>
              )}
            </main>
          </div>

          <MobileNavigation activeView={activeView} onViewChange={handleViewChange} />
          {openPanel === 'menu' && <MobileWorkspaceMenu activeView={activeView} onViewChange={handleViewChange} fullName={fullName}
            onSwitchRepository={chooseRepository} onClose={() => setOpenPanel(null)} user={user} onLogout={handleLogout}
            themeControl={themeControl} onRefresh={refreshRepository} refreshing={isLoading} />}
          {openPanel === 'repository' && (
            <Dialog titleId="switch-repository-heading" onClose={() => setOpenPanel(null)} className="max-w-md">
              <div className="space-y-4 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="section-title" id="switch-repository-heading">Switch repository</h2>
                  <button type="button" className="btn-ghost" onClick={() => setOpenPanel(null)}>Close</button>
                </div>
                <RepoInput onSubmit={value => { setOpenPanel(null); loadRepo(value); }} isLoading={isLoading} />
              </div>
            </Dialog>
          )}
          <LiveEventToast events={liveEvents} onDismiss={dismissLiveEvent} />
        </div>
      )}
    </div>
  );
}

export default App;
