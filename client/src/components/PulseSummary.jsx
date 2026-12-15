import PropTypes from 'prop-types';

const healthColors = {
  Healthy: 'bg-success-100 text-success-800',
  'At Risk': 'bg-warning-100 text-warning-800',
  Critical: 'bg-danger-100 text-danger-800',
};

function PulseSummary({ summary, summaryError, aiPending, branch, shortSha, syncedAt, onOpenActivity }) {
  if (!summary) {
    return (
      <section className="premium-card space-y-3 p-4 sm:p-5">
        <h2 className="section-title">{summaryError ? 'AI summary unavailable' : 'AI summary'}</h2>
        <p role="status" className="mt-2 text-sm text-surface-600">
          {aiPending ? 'Generating a summary. GitHub data is available while it runs.' : summaryError || 'A summary has yet to be generated for this snapshot.'}
        </p>
        {summaryError && <button className="btn-secondary" type="button" onClick={onOpenActivity}>View GitHub activity</button>}
      </section>
    );
  }

  const details = [
    { label: 'Highlights', items: summary.highlights, tone: 'bg-success-50 text-success-800' },
    { label: 'Concerns', items: summary.concerns, tone: 'bg-warning-50 text-warning-800' },
    { label: 'Blockers', items: summary.blockers, tone: 'bg-danger-50 text-danger-800' },
  ].filter(detail => detail.items?.length);

  return (
    <section className="premium-card min-w-0 p-4 sm:p-5" aria-labelledby="ai-summary-heading">
      <h2 id="ai-summary-heading" className="section-title mb-3">AI summary</h2>
      {summary.headline && <p className="break-words text-sm font-semibold leading-5">{summary.headline}</p>}
      <p className="mt-1.5 break-words text-sm leading-6 text-surface-600">{summary.summary}</p>
      {(branch || shortSha || syncedAt) && <div className="mt-3 rounded-lg bg-surface-100 px-3.5 py-2.5 text-surface-700">
        <p className="text-xs font-medium">GitHub snapshot</p>
        <p className="mt-1 break-words font-mono text-[11px]">{[branch, shortSha, syncedAt].filter(Boolean).join(' · ')}</p>
      </div>}
      {(details.length > 0 || summary.overallHealth || summary.recommendation) && <details className="mt-3">
        <summary className="cursor-pointer rounded-md px-0.5 py-2 font-medium text-brand-800">Review summary details</summary>
        {summary.overallHealth && <p className={'status-badge ' + (healthColors[summary.overallHealth] || 'bg-surface-100 text-surface-700')}>{summary.overallHealth}</p>}
        {details.length > 0 && <div className="mt-3 space-y-2">
          {details.map(({ label, items, tone }) => (
            <div key={label} className={'min-w-0 rounded-lg px-3 py-2 ' + tone}>
              <h3 className="text-sm font-semibold">{label}</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-5 text-surface-600">
                {items.map((item, index) => <li key={index} className="break-words">{item}</li>)}
              </ul>
            </div>
          ))}
        </div>}

      {summary.recommendation && (
        <div className="mt-4 rounded-xl bg-brand-50 px-3.5 py-3">
          <h3 className="text-sm font-semibold text-brand-800">Recommended next step</h3>
          <p className="mt-1 break-words text-sm leading-5 text-surface-700">{summary.recommendation}</p>
        </div>
      )}
      </details>}
    </section>
  );
}

PulseSummary.propTypes = {
  summary: PropTypes.object,
  summaryError: PropTypes.string,
  aiPending: PropTypes.bool,
  branch: PropTypes.string,
  shortSha: PropTypes.string,
  syncedAt: PropTypes.string,
  onOpenActivity: PropTypes.func.isRequired,
};

export default PulseSummary;
