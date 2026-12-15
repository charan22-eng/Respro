const timeFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short',
});

export function repositoryTime(value) {
  const time = value ? new Date(value) : null;
  return time && Number.isFinite(time.getTime()) ? timeFormat.format(time) : null;
}

export const isSyncActive = status => ['queued', 'running', 'retry'].includes(status);

export function syncNotice({ syncStatus, syncError, syncRetryAt }, hasSnapshot) {
  if (syncStatus === 'retry') {
    const retry = repositoryTime(syncRetryAt);
    return {
      title: syncError === 'GITHUB_RATE_LIMIT' ? 'GitHub rate limit reached' : 'GitHub sync paused',
      detail: retry ? `Next attempt at ${retry}.` : 'A retry is scheduled.',
      warning: true,
    };
  }
  if (syncStatus === 'failed') {
    return { title: 'GitHub sync failed', detail: 'Use Refresh to try again.', warning: true };
  }
  if (syncStatus === 'running') {
    return { title: 'Fetching repository data', detail: 'GitHub is providing branches, commits, and pull requests.' };
  }
  if (syncStatus === 'queued' || !hasSnapshot) {
    return { title: 'GitHub sync queued', detail: hasSnapshot ? 'Checking GitHub for newer activity.' : 'The first snapshot will open once GitHub data is ready.' };
  }
  return null;
}
