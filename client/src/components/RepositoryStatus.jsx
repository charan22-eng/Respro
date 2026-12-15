import PropTypes from 'prop-types';
import { repositoryTime, syncNotice } from '../utils/repositoryStatus';

export function RepositorySync({ pulse, hasSnapshot, onChooseRepository, onOpenActivity, onRetry }) {
  const notice = syncNotice(pulse, hasSnapshot);
  if (!notice) return null;

  const tone = notice.warning ? 'border-warning-200 bg-warning-100' : 'border-surface-200 bg-surface-100';
  const lastSnapshot = repositoryTime(pulse.repoData?.fetchedAt);
  const content = <div className="min-w-0 space-y-1" role="status">
    <p className="font-semibold">{notice.title}</p>
    <p className="break-words text-sm text-surface-700">
      {notice.detail}
      {hasSnapshot && (lastSnapshot ? ` Showing the snapshot from ${lastSnapshot}.` : ' Showing the last available snapshot.')}
    </p>
  </div>;

  if (hasSnapshot) return (
    <div className={'flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ' + tone}>
      {content}
      {notice.warning && onOpenActivity && <button type="button" className="btn-secondary" onClick={onOpenActivity}>Open activity</button>}
    </div>
  );

  return (
    <div className="space-y-5">
      <header>
        <h1 className="page-title">Repository sync</h1>
        <p className="mt-1.5 break-all text-sm text-surface-600">{pulse.repoData.meta.fullName}</p>
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-label="GitHub sync status" className="premium-card space-y-4 p-4 sm:p-5">
          <div className={'rounded-md border p-3 ' + tone}>{content}</div>
          <ul className="divide-y divide-surface-200 rounded-md border border-surface-200 text-sm">
            <li className="flex flex-wrap justify-between gap-x-3 px-3 py-2.5"><span>Repository access checked</span><span className="text-success-800">Complete</span></li>
            <li className="flex flex-wrap justify-between gap-x-3 px-3 py-2.5">
              <span>Fetch GitHub snapshot</span>
              <span className="text-surface-600">{{ running: 'In progress', retry: 'Waiting to retry', failed: 'Failed' }[pulse.syncStatus] || 'Queued'}</span>
            </li>
          </ul>
          <div className="flex flex-wrap gap-2">
            {pulse.syncStatus === 'failed' && <button type="button" className="btn-primary" onClick={onRetry}>Try sync again</button>}
            <button type="button" className="btn-secondary" onClick={onChooseRepository}>Choose another repository</button>
          </div>
        </section>
        <aside className="premium-card space-y-2 p-4 sm:p-5">
          <h2 className="section-title">Commit analysis</h2>
          <p className="text-sm text-surface-600">The GitHub snapshot provides the commit list. Select a revision from Activity to analyze it.</p>
        </aside>
      </div>
    </div>
  );
}

RepositorySync.propTypes = {
  pulse: PropTypes.object.isRequired, hasSnapshot: PropTypes.bool.isRequired,
  onChooseRepository: PropTypes.func.isRequired, onOpenActivity: PropTypes.func, onRetry: PropTypes.func.isRequired,
};
