function BranchList({ branches }) {
  const sortedBranches = [...branches].sort((a, b) => {
    // Stale branches first, then by last commit date
    if (a.isStale && !b.isStale) return -1;
    if (!a.isStale && b.isStale) return 1;
    return new Date(b.lastCommitDate) - new Date(a.lastCommitDate);
  });

  const displayedBranches = sortedBranches.slice(0, 10);

  const formatDate = (dateStr) => {
    if (!dateStr) return 'Unknown';
    const date = new Date(dateStr);
    const now = new Date();
    const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="premium-card min-w-0 p-4 sm:p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-surface-900">Branches</h3>
        <span className="text-sm text-surface-500">{branches.length} total</span>
      </div>
      
      {displayedBranches.length === 0 ? (
        <p className="text-surface-500 text-sm">No branches found</p>
      ) : (
        <div className="space-y-3">
          {displayedBranches.map((branch) => (
            <div
              key={branch.name}
              className={`flex flex-wrap items-start justify-between gap-2 p-3 rounded-xl transition-colors ${
                branch.isStale ? 'bg-danger-50 border border-danger-200' : 'bg-surface-50 hover:bg-surface-100'
              }`}
            >
              <div className="flex min-w-0 items-start gap-2">
                <svg
                  className={`mt-0.5 h-4 w-4 shrink-0 ${branch.isStale ? 'text-danger-500' : 'text-surface-400'}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M13 10V3L4 14h7v7l9-11h-7z"
                  />
                </svg>
                <div className="min-w-0">
                  <span className="break-all text-sm font-medium text-surface-900">{branch.name}</span>
                  {branch.isStale && (
                    <span className="ml-2 status-badge bg-danger-100 text-danger-800">
                      Stale
                    </span>
                  )}
                  {branch.hasOpenPR && (
                    <span className="ml-2 status-badge bg-success-100 text-success-800">
                      Has PR
                    </span>
                  )}
                </div>
              </div>
              <div className="min-w-0 break-all text-right">
                <div className="text-sm text-surface-600">{formatDate(branch.lastCommitDate)}</div>
                <div className="text-xs text-surface-400">{branch.lastCommitAuthor}</div>
              </div>
            </div>
          ))}
        </div>
      )}
      
      {branches.length > 10 && (
        <p className="mt-3 text-sm text-surface-500 text-center">
          +{branches.length - 10} more branches
        </p>
      )}
    </div>
  );
}

export default BranchList;
