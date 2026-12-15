import PropTypes from 'prop-types';
import { useQuery } from '@tanstack/react-query';
import { getContributorFlags } from '../utils/api';

function ContributorFlagBadge({ owner, repo, username }) {
  const { data } = useQuery({
    queryKey: ['contributorFlags', owner, repo, username],
    queryFn: () => getContributorFlags(owner, repo, username),
    staleTime: 60000,
    enabled: Boolean(owner && repo && username),
  });
  const flags = data?.flags ?? [];
  if (!flags.length) return null;

  return (
    <details className="min-w-0 rounded-lg border border-danger-200 bg-danger-50 px-2.5 py-0.5 text-danger-800">
      <summary className="min-h-8 cursor-pointer rounded-md py-1.5 text-xs font-semibold">
        @{username} · {flags.length} {flags.length === 1 ? 'flag' : 'flags'}
      </summary>
      <div className="max-w-xs space-y-2 pb-2 text-xs">
        <p className="font-semibold">Overdue task history</p>
        <ul className="space-y-2">
          {flags.slice(0, 5).map((flag, index) => (
            <li key={flag.taskId || index} className="border-l-2 border-danger-300 pl-2">
              <span className="block break-words font-medium">{flag.taskTitle}</span>
              <span>{flag.daysOverdue}d overdue on {new Date(flag.flaggedAt).toLocaleDateString()}</span>
            </li>
          ))}
        </ul>
        {flags.length > 5 && <p>{flags.length - 5} more flags</p>}
      </div>
    </details>
  );
}

ContributorFlagBadge.propTypes = {
  owner: PropTypes.string.isRequired,
  repo: PropTypes.string.isRequired,
  username: PropTypes.string.isRequired,
};

export default ContributorFlagBadge;
