function ErrorDisplay({ error, onRetry, onReset, recoveryAction }) {
  // Parse error message
  const errorData = error?.response?.data || error?.data || {};
  const errorMessage = errorData.error || error?.message || 'An unexpected error occurred';
  const errorCode = errorData.code || 'UNKNOWN_ERROR';

  const getErrorDetails = () => {
    switch (errorCode) {
      case 'REPOSITORY_NOT_FOUND':
      case 'REPO_NOT_FOUND':
        return {
          title: 'Repository not found',
          description: 'Check the owner and repository name. Sign in with GitHub if the repository is private.',
          icon: (
            <svg className="w-6 h-6 text-danger-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          )
        };
      case 'GITHUB_RATE_LIMIT':
      case 'RATE_LIMITED':
        return {
          title: 'GitHub rate limit reached',
          description: 'GitHub API rate limit has been reached. Please wait a few minutes and try again.',
          icon: (
            <svg className="w-6 h-6 text-warning-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          )
        };
      case 'REPOSITORY_ACCESS_DENIED':
      case 'ACCESS_DENIED':
      case 'INSTALLATION_REQUIRED':
        return {
          title: errorCode === 'INSTALLATION_REQUIRED' ? 'Connect a private repository' : 'Repository access denied',
          description: errorCode === 'INSTALLATION_REQUIRED' ? errorMessage : 'Sign in with a GitHub account that can access this repository.',
          icon: (
            <svg className="w-6 h-6 text-warning-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          )
        };
      case 'INVALID_REPOSITORY':
      case 'INVALID_URL':
        return {
          title: 'Invalid repository URL',
          description: 'Please enter a valid GitHub repository URL (e.g., facebook/react or https://github.com/facebook/react).',
          icon: (
            <svg className="w-6 h-6 text-danger-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          )
        };
      default:
        return {
          title: 'Could not load repository',
          description: errorMessage,
          icon: (
            <svg className="w-6 h-6 text-danger-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          )
        };
    }
  };

  const { title, description, icon } = getErrorDetails();

  return (
    <section className="premium-card w-full max-w-lg p-5 sm:p-8">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-surface-100" aria-hidden="true">{icon}</div>
        <h1 className="page-title">{title}</h1>
        <p className="mb-5 mt-2 break-words text-sm leading-6 text-surface-600" role="alert">{description}</p>
        {errorData.requestId && <p className="mb-4 break-all rounded-lg bg-surface-100 px-3 py-2 font-mono text-xs text-surface-600">Request {errorData.requestId}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {recoveryAction}
          <button
            type="button"
            onClick={onRetry}
            className={recoveryAction ? 'btn-secondary' : 'btn-primary'}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={onReset}
            className="btn-secondary"
          >
            Choose another repository
          </button>
        </div>
    </section>
  );
}

export default ErrorDisplay;
