import { useEffect, useState } from 'react';
import { HubConnectionState } from '@microsoft/signalr';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth';
import { createTaskConnection, isTaskChangedMessage, retryDelay, TASK_CHANGED } from './connection';

export type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

/** Changes that arrive close together are applied in one refetch. */
export const BATCH_MS = 250;

function refreshTaskViews(queryClient: QueryClient, taskIds: Iterable<number> | 'all') {
  void queryClient.invalidateQueries({ queryKey: ['tasks'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  if (taskIds === 'all') {
    void queryClient.invalidateQueries({ queryKey: ['task'] });
    return;
  }
  for (const id of taskIds) void queryClient.invalidateQueries({ queryKey: ['task', id] });
}

/**
 * When the live connection is lost, ask the API whether the session is still valid. If the token
 * was revoked (password changed on another device, account removed) the API answers 401 and the
 * app signs out at once, instead of waiting for the next screen to load.
 */
function checkSession() {
  authApi.me().catch(() => undefined);
}

/**
 * Keeps the task screens current while someone else changes a task you can see.
 * The server only says which task changed; the data is re-read through the normal API, so every
 * permission check still applies. Runs while a user is signed in, and stops when they sign out.
 */
export function useLiveUpdates(userId: number | undefined): LiveStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>('connecting');

  useEffect(() => {
    if (userId === undefined) return undefined;

    const connection = createTaskConnection();
    const pending = new Set<number>();
    let batch: ReturnType<typeof setTimeout> | undefined;
    let restart: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let stopped = false;

    connection.on(TASK_CHANGED, (message: unknown) => {
      if (!isTaskChangedMessage(message)) return;
      pending.add(message.taskId);
      batch ??= setTimeout(() => {
        batch = undefined;
        refreshTaskViews(queryClient, [...pending]);
        pending.clear();
      }, BATCH_MS);
    });
    connection.onreconnecting(() => {
      setStatus('reconnecting');
      checkSession();
    });
    connection.onreconnected(() => {
      setStatus('live');
      refreshTaskViews(queryClient, 'all'); // changes made while we were away were not pushed
    });

    const start = async () => {
      if (stopped || connection.state !== HubConnectionState.Disconnected) return;
      try {
        await connection.start();
        if (stopped) return;
        attempts = 0;
        setStatus('live');
        refreshTaskViews(queryClient, 'all'); // changes made before the connection opened were not pushed
      } catch {
        if (stopped) return;
        setStatus('offline');
        checkSession();
        restart = setTimeout(() => void start(), retryDelay({ previousRetryCount: attempts++ }));
      }
    };
    // Automatic reconnect gives up only when it cannot even begin; start over in that case.
    connection.onclose(() => {
      if (stopped) return;
      setStatus('offline');
      checkSession();
      restart = setTimeout(() => void start(), retryDelay({ previousRetryCount: attempts++ }));
    });

    void start();

    return () => {
      stopped = true;
      clearTimeout(batch);
      clearTimeout(restart);
      void connection.stop();
    };
  }, [userId, queryClient]);

  return status;
}
