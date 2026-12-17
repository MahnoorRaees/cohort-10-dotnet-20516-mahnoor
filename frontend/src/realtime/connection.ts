import {
  HubConnectionBuilder,
  HttpTransportType,
  LogLevel,
  type HubConnection,
  type RetryContext,
} from '@microsoft/signalr';
import { apiUrl } from '../api/client';
import { loadSession } from '../auth/session';

export const TASK_HUB_PATH = '/hubs/tasks';
export const TASK_CHANGED = 'taskChanged';

export type TaskChangeKind = 'Created' | 'Updated' | 'Deleted';

/** What the server pushes: which task changed and how. It never carries task data. */
export interface TaskChangedMessage {
  taskId: number;
  kind: TaskChangeKind;
}

const KINDS: readonly string[] = ['Created', 'Updated', 'Deleted'];

/** Accepts only the shape the server sends, so a malformed message cannot reach the cache code. */
export function isTaskChangedMessage(value: unknown): value is TaskChangedMessage {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.taskId === 'number' &&
    Number.isSafeInteger(v.taskId) &&
    v.taskId > 0 &&
    typeof v.kind === 'string' &&
    KINDS.includes(v.kind)
  );
}

/** Quick retries first, then every 30 seconds for as long as the page is open. */
export function retryDelay(context: Pick<RetryContext, 'previousRetryCount'>): number {
  const steps = [0, 2_000, 5_000, 10_000];
  return steps[context.previousRetryCount] ?? 30_000;
}

/**
 * Opens the task hub. The token is read from the session on every (re)connect, so a token renewed
 * by a password change is picked up. Credentials are never sent as cookies.
 */
export function createTaskConnection(): HubConnection {
  return (
    new HubConnectionBuilder()
      .withUrl(apiUrl(TASK_HUB_PATH), {
        accessTokenFactory: () => loadSession()?.token ?? '',
        // The server offers only these two; WebSockets first.
        transport: HttpTransportType.WebSockets | HttpTransportType.LongPolling,
        withCredentials: false,
      })
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: retryDelay })
      // Silent: the client's own log lines can include connection URLs, and the WebSocket URL carries
      // the token. The connection state is shown in the top bar instead.
      .configureLogging(LogLevel.None)
      .build()
  );
}
