import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

export function useSseConnection(enabled: boolean): { connected: boolean } {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }

    const eventSource = new EventSource('/api/events', { withCredentials: true });

    const invalidateAllLiveQueries = () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['runs'] });
      queryClient.invalidateQueries({ queryKey: ['run'] });
      queryClient.invalidateQueries({ queryKey: ['run-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['workflows'] });
      queryClient.invalidateQueries({ queryKey: ['repositories'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    };

    eventSource.addEventListener('connected', () => {
      setConnected(true);
    });

    eventSource.addEventListener('run-updated', invalidateAllLiveQueries);
    eventSource.addEventListener('job-updated', () => {
      queryClient.invalidateQueries({ queryKey: ['run-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['run'] });
    });
    eventSource.addEventListener('sync-completed', invalidateAllLiveQueries);
    eventSource.addEventListener('webhook-received', () => {
      queryClient.invalidateQueries({ queryKey: ['webhooks'] });
      invalidateAllLiveQueries();
    });

    eventSource.onerror = () => {
      setConnected(false);
    };

    return () => {
      setConnected(false);
      eventSource.close();
    };
  }, [enabled, queryClient]);

  return { connected };
}
