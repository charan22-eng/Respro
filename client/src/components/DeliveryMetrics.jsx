import PropTypes from 'prop-types';

function duration(minutes) {
  if (!Number.isFinite(minutes)) return '—';
  if (minutes < 60) return minutes + ' m';
  const remainder = minutes % 60;
  return Math.floor(minutes / 60) + ' h' + (remainder ? ' ' + remainder + ' m' : '');
}

export default function DeliveryMetrics({ metrics, waitingForReview }) {
  const { firstReview, merge, merged, productionDeployments, windowDays } = metrics;
  const timing = [
    ['Time to first review', firstReview, 'reviews'],
    ['Time to merge', merge, 'merges'],
  ].map(([label, metric, unit]) => [label, duration(metric?.median),
    metric?.samples ? `${metric.samples} observed ${unit} · p90 ${duration(metric.p90)}` : 'Awaiting an observed event']);
  const mergedMetric = ['Merged pull requests', merged, `Observed over ${windowDays} days`];
  const deploymentMetric = ['Production deployments', productionDeployments, `Successful deploys over ${windowDays} days`];
  const entries = waitingForReview == null ? [...timing, mergedMetric, deploymentMetric]
    : [['Waiting for review', waitingForReview, 'Open pull requests'], ...timing, deploymentMetric];

  return (
    <dl aria-label="Observed delivery metrics" className="metrics-strip">
      {entries.map(([label, value, detail]) => (
        <div key={label}>
          <dt className="text-sm text-surface-600">{label}</dt>
          <dd className="mt-1 text-[1.625rem] font-semibold leading-tight tracking-tight tabular-nums sm:text-[2rem]">{value}</dd>
          <dd className="mt-1 text-xs leading-5 text-surface-600">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

DeliveryMetrics.propTypes = { metrics: PropTypes.object.isRequired, waitingForReview: PropTypes.number };
