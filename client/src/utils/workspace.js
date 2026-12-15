import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { workspaceRequest } from './api';

export function useWorkspaceReport({ owner, repo, workspaceKey, userId, enabled, refreshKey }) {
  const query = useQuery({
    queryKey: ['workspace', owner, repo, userId, workspaceKey],
    queryFn: ({ signal }) => workspaceRequest(owner, repo, '', { signal }),
    enabled,
    retry: false,
  });
  const { refetch } = query;

  useEffect(() => {
    if (enabled && refreshKey > 0) refetch();
  }, [enabled, refreshKey, refetch]);

  return query;
}
