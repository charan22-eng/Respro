
import { useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useMutation } from '@tanstack/react-query';
import { githubLoginUrl, workspaceRequest, workspaceUrl } from '../utils/api';
import { currentForecast } from '../components/PullRequestList';
import DeliveryMetrics from '../components/DeliveryMetrics';

const forecastLabels = { clean: 'Merge test passed', conflict: 'Conflict confirmed', unavailable: 'Merge test unavailable', stale: 'Recheck needed' };
const jobLabels = { 'pr-risk': 'Merge forecast', 'repository-analysis': 'Commit analysis batch', sync: 'GitHub sync', index: 'Code index', summary: 'AI summary', digest: 'Slack digest', issue: 'GitHub issue', deadline: 'Deadline review', analysis: 'Commit analysis' };

function Settings({ state, onSave, pending }) {
  const [settings, setSettings] = useState(state.settings);
  const toggle = event => setSettings(previous => ({ ...previous, [event.target.name]: event.target.checked }));
  return (
    <form className="space-y-4" onSubmit={event => {
      event.preventDefault();
      const values = { ...settings, projectId: settings.projectId?.trim() || null };
      const keys = ['publishChecks', 'indexCode', 'digestEnabled', 'digestHourUtc', 'projectId'];
      onSave(Object.fromEntries(keys.filter(key => values[key] !== (state.settings[key] ?? null)).map(key => [key, values[key]])));
    }}>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="publishChecks" className="mt-1 accent-brand-700" checked={settings.publishChecks} onChange={toggle} />
        <span><strong className="font-semibold">Publish advisory GitHub Checks</strong><br /><span className="text-surface-600">Attach a neutral merge forecast to the current pull request commit.</span></span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="indexCode" className="mt-1 accent-brand-700" checked={settings.indexCode} onChange={toggle} />
        <span><strong className="font-semibold">Index repository source for chat</strong><br /><span className="text-surface-600">Store a bounded sample of supported source files and cite exact commit lines in answers.</span></span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="digestEnabled" className="mt-1 accent-brand-700" checked={settings.digestEnabled} onChange={toggle} disabled={!state.integrations.slack} />
        <span><strong className="font-semibold">Send a daily Slack review digest</strong><br /><span className="text-surface-600">{state.integrations.slack ? 'Send to the Slack channel configured for this repository.' : 'A deployment administrator must configure a destination for this repository.'}</span></span>
      </label>
      {settings.digestEnabled && (
        <label className="block text-sm font-medium">
          Delivery hour in UTC
          <input className="input-primary mt-1 max-w-28" type="number" min="0" max="23" required value={settings.digestHourUtc} onChange={event => setSettings(previous => ({ ...previous, digestHourUtc: event.target.valueAsNumber }))} />
        </label>
      )}
      <label className="block text-sm font-medium">
        GitHub Project node ID
        <input className="input-primary mt-1 max-w-sm" value={settings.projectId || ''} maxLength={124} placeholder="PVT_…" onChange={event => setSettings(previous => ({ ...previous, projectId: event.target.value }))} />
      </label>
      {state.settings.project && <a className="text-sm font-medium text-brand-800 underline" href={state.settings.project.url} target="_blank" rel="noreferrer">{state.settings.project.title}</a>}
      <div>
        <button type="submit" className="btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Save integrations'}</button>
      </div>
    </form>
  );
}

function IssueForm({ project, onCreate, pending }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [addToProject, setAddToProject] = useState(false);
  const requestId = useRef(null);
  return (
    <form className="space-y-3" onSubmit={async event => {
      event.preventDefault();
      requestId.current ||= crypto.randomUUID();
      try {
        await onCreate({ title, body, addToProject, requestId: requestId.current });
        requestId.current = null;
        setTitle('');
        setBody('');
        setAddToProject(false);
      } catch {
        // Keep the same identity for an ambiguous network retry.
      }
    }}>
      <label className="block text-sm font-medium">
        Issue title
        <input className="input-primary mt-1" required maxLength={160} value={title} onChange={event => setTitle(event.target.value)} />
      </label>
      <label className="block text-sm font-medium">
        Description
        <textarea className="input-primary mt-1 min-h-20 resize-y" maxLength={4500} value={body} onChange={event => setBody(event.target.value)} />
      </label>
      {project && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="accent-brand-700" checked={addToProject} onChange={event => setAddToProject(event.target.checked)} />
          Add to {project.title}
        </label>
      )}
      <button className="btn-primary" type="submit" disabled={pending || !title.trim()}>{pending ? 'Queuing…' : 'Create GitHub issue'}</button>
    </form>
  );
}

function TeamOperationsPage({ owner, repo, user, permitted, installUrl, query, onOpenCollisions }) {
  const [extra, setExtra] = useState(null);
  const [reviewFilter, setReviewFilter] = useState('all');
  const [view, setView] = useState('queue');
  const { data: state, refetch } = query;
  const action = useMutation({
    mutationFn: ({ path, method = 'POST', body }) => workspaceRequest(owner, repo, path, { method, body }),
    onSuccess: () => refetch(),
  });
  const details = useMutation({
    mutationFn: path => workspaceRequest(owner, repo, path),
    onSuccess: setExtra,
  });

  if (!permitted || query.isPending || query.isError) {
    return (
      <section className="space-y-4">
        <h1 className="page-title">Team operations</h1>
        <div className="premium-card space-y-3 p-5">
          {!permitted && (
            <>
              <p className="text-sm text-surface-700">{user ? 'Team operations requires GitHub access to this repository’s workspace.' : 'Sign in to open your repository’s review queue and integrations.'}</p>
              {!user && <a href={githubLoginUrl()} className="btn-primary">Sign in with GitHub</a>}
            </>
          )}
          {permitted && query.isPending && <p role="status" className="text-sm text-surface-600">Loading team operations…</p>}
          {permitted && query.isError && (
            <>
              <p role="alert" className="text-sm text-danger-800">{query.error.message}</p>
              <button type="button" className="btn-secondary" onClick={() => refetch()}>Try again</button>
            </>
          )}
        </div>
      </section>
    );
  }

  const editor = ['admin', 'editor'].includes(state.role);
  const settings = state.settings;
  const waiting = state.open.filter(pr => !pr.isDraft && !pr.reviewedAt);
  const conflicts = state.open.filter(pr => currentForecast(pr)?.mergeState === 'conflict');
  const visiblePulls = { all: state.open, waiting, conflicts }[reviewFilter];
  return (
    <div className="min-w-0 space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">{view === 'queue' ? 'Team operations' : 'Workspace integrations'}</h1>
          <p className="mt-1.5 text-sm text-surface-600">{view === 'queue' ? 'Pull request reviews and observed delivery events.' : owner + '/' + repo}</p>
        </div>
        {view === 'queue' ? <a className="btn-secondary" href={workspaceUrl(owner, repo, '/metrics.csv')}>Download metrics CSV</a>
          : <button type="button" className="btn-secondary" onClick={() => setView('queue')}>Back to review queue</button>}
      </header>
      <nav aria-label="Team operations views" className="view-tabs w-fit">
        <button type="button" className="view-tab" aria-pressed={view === 'queue'} onClick={() => setView('queue')}>Review queue</button>
        <button type="button" className="view-tab" aria-pressed={view === 'integrations'} onClick={() => setView('integrations')}>Integrations</button>
      </nav>
      {[action.error, details.error].filter(Boolean).map((error, index) => <p key={index} role="alert" className="rounded-lg bg-danger-50 p-3 text-sm text-danger-800">{error.message}</p>)}
      {action.isSuccess && <p role="status" className="text-sm text-success-700">{action.data.status === 'queued' ? 'Request queued.' : 'Integrations saved.'}</p>}
      {!state.installed && (
        <section className="premium-card flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="max-w-xl text-sm text-surface-700">Connect the GitHub App to enable forecasts, delivery events and GitHub issue creation.</p>
          {installUrl && <a href={installUrl} className="btn-primary">Install the GitHub App</a>}
        </section>
      )}
      {view === 'queue' && <>
      <DeliveryMetrics metrics={state.metrics} waitingForReview={waiting.length} />
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:gap-8">
      <section className="activity-ledger space-y-3 pt-5" aria-labelledby="review-queue">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title" id="review-queue">Review queue</h2>
          {state.open.length > 0 && <select aria-label="Filter review queue" className="input-primary w-auto max-w-full"
            value={reviewFilter} onChange={event => setReviewFilter(event.target.value)}>
            <option value="all">All open ({state.open.length})</option>
            <option value="waiting">Awaiting review ({waiting.length})</option>
            <option value="conflicts">Confirmed conflicts ({conflicts.length})</option>
          </select>}
        </div>
        {state.open.length > 0 && !visiblePulls.length && <p role="status" className="py-3 text-sm text-surface-600">
          No pull requests match this filter. <button className="text-brand-800 underline" type="button" onClick={() => setReviewFilter('all')}>Show all</button>
        </p>}
        {!state.open.length && <div className="rounded-lg bg-success-50 p-3"><p className="text-sm font-semibold">Review queue is clear</p><p className="mt-1 text-xs text-surface-600">No open pull requests in the latest data.</p></div>}
        {!!visiblePulls.length && (
          <ul className="mt-4 divide-y divide-surface-200">
            {visiblePulls.map(pr => (
              <li key={pr.number} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <a className="break-words font-semibold text-brand-800 underline-offset-2 hover:underline" href={pr.url} target="_blank" rel="noreferrer">#{pr.number} {pr.title}</a>
                  <p className="mt-1 text-xs text-surface-600">{pr.author} · {pr.hoursOpen ?? 'Unknown'}h open · {pr.isDraft ? 'Draft' : pr.reviewedAt ? 'Review recorded' : 'Awaiting observed review'}</p>
                  {currentForecast(pr) ? (
                    <p className="mt-2 flex flex-wrap items-center gap-2 break-words text-xs text-surface-600">
                      <span className={'status-badge status-dot ' + (pr.forecast.mergeState === 'conflict' ? 'bg-danger-100 text-danger-800' : pr.forecast.mergeState === 'clean' ? 'bg-success-100 text-success-800' : 'bg-warning-100 text-warning-800')}>{forecastLabels[pr.forecast.mergeState]}</span>
                      {pr.forecast.coverage === 'partial' && ' · Partial coverage'}
                      {!!pr.forecast.overlaps?.length && ' · Overlap with ' + pr.forecast.overlaps.map(item => '#' + item.number).join(', ')}
                    </p>
                  ) : pr.forecast && !pr.isDraft && <p className="mt-2 text-xs text-warning-800">Recheck needed</p>}
                </div>
                {editor && state.installed && !pr.isDraft && <button type="button" className="btn-ghost" disabled={action.isPending} onClick={() => action.mutate({ path: '/pulls/' + pr.number + '/forecast' })}>{pr.forecast ? 'Recheck forecast' : 'Queue forecast'}</button>}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="btn-secondary" onClick={onOpenCollisions}>Open collision radar</button>
      </section>
      <section className="premium-card min-w-0 space-y-3 p-4 sm:p-5" aria-labelledby="digest-heading">
        <div>
          <h2 className="section-title" id="digest-heading">Slack review digest</h2>
          <p className="mt-1 text-sm text-surface-600">Review priorities and confirmed conflicts from the current queue.</p>
        </div>
        <span className={'status-badge status-dot ' + (settings.digestEnabled && state.integrations?.slack ? 'bg-success-100 text-success-800' : 'bg-surface-100 text-surface-700')}>
          {settings.digestEnabled && state.integrations?.slack ? 'Delivery enabled' : 'Delivery off'}
        </span>
        {extra?.digest && <pre className="whitespace-pre-wrap break-words rounded-lg bg-surface-100 p-3 font-sans text-sm text-surface-800">{extra.digest}</pre>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => details.mutate('/digest-preview')} disabled={details.isPending}>Preview Slack digest</button>
          <button type="button" className="btn-ghost" onClick={() => setView('integrations')}>Manage integrations</button>
        </div>
      </section>
      </div>
      </>}
      {view === 'integrations' && state.installed && !editor && (
        <p className="premium-card p-4 text-sm text-surface-600">Repository editors can create GitHub issues. Workspace admins manage integration settings.</p>
      )}
      {view === 'integrations' && state.installed && editor && (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2 lg:gap-5">
          {state.role === 'admin' && (
            <section className="premium-card space-y-4 p-4 sm:p-5">
              <div>
                <h2 className="section-title">Connected services</h2>
                <p className="mt-1 text-xs text-surface-600">Approval and delivery settings for {owner}/{repo}.</p>
              </div>
              <Settings key={JSON.stringify(settings)} state={state} pending={action.isPending} onSave={body => action.mutate({ path: '/settings', method: 'PATCH', body })} />
              {settings.indexCode && <p className="text-sm text-surface-600">{state.index?.state === 'ready' ? 'Code index ready · ' + state.index.chunks + ' excerpts' : 'Code indexing will run after a repository sync.'}</p>}
            </section>
          )}
          <section className="premium-card space-y-4 p-4 sm:p-6">
            <h2 className="section-title">Create a GitHub issue</h2>
            <IssueForm project={settings.project} pending={action.isPending} onCreate={body => action.mutateAsync({ path: '/issues', body })} />
            {!!state.issues.length && (
              <ul className="space-y-2 border-t border-surface-200 pt-3 text-sm">
                {state.issues.map((issue, index) => (
                  <li key={index} className="break-words">
                    {issue.url ? <a className="font-medium text-brand-800 underline" href={issue.url} target="_blank" rel="noreferrer">{issue.title}</a> : issue.title}
                    <span className="text-surface-600"> · {issue.state}{issue.projectState ? ' · Project ' + issue.projectState : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      <section className="premium-card space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title">Recent background jobs</h2>
          {state.role === 'admin' && <button className="btn-secondary" type="button" onClick={() => details.mutate('/audit')} disabled={details.isPending}>View audit log</button>}
        </div>
        {!state.jobs.length && <p className="text-sm text-surface-600">No recent jobs.</p>}
        <ul className="divide-y divide-surface-200 text-sm text-surface-700">
          {state.jobs.map(job => <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><span>{jobLabels[job.kind] || job.kind}</span><span className={'status-badge status-dot ' + (job.status === 'completed' ? 'bg-success-100 text-success-800' : job.status === 'retry' || job.status === 'failed' ? 'bg-warning-100 text-warning-800' : 'bg-surface-100 text-surface-700')}>{job.status}{job.errorCode ? ' · ' + job.errorCode : ''}</span></li>)}
        </ul>
        {extra?.events && (
          <div className="border-t border-surface-200 pt-3 text-sm text-surface-600">
            <h3 className="font-semibold text-surface-900">Recent audit events</h3>
            {!extra.events.length && <p className="mt-2">No audit events recorded.</p>}
            <ul className="mt-2 space-y-2">
              {extra.events.map((event, index) => <li key={index}>{event.action} · {event.actor} · {new Date(event.date).toLocaleString()}</li>)}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}

Settings.propTypes = { state: PropTypes.object.isRequired, onSave: PropTypes.func.isRequired, pending: PropTypes.bool };
IssueForm.propTypes = { project: PropTypes.object, onCreate: PropTypes.func.isRequired, pending: PropTypes.bool };
TeamOperationsPage.propTypes = {
  owner: PropTypes.string.isRequired,
  repo: PropTypes.string.isRequired,
  user: PropTypes.object,
  permitted: PropTypes.bool,
  installUrl: PropTypes.string,
  query: PropTypes.object.isRequired,
  onOpenCollisions: PropTypes.func.isRequired,
};

export default TeamOperationsPage;
