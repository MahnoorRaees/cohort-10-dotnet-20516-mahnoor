import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeHubs } from '../test/fakeHub';
import { isTaskChangedMessage, retryDelay, TASK_CHANGED } from './connection';
import { LiveBadge } from './LiveBadge';
import { BATCH_MS, useLiveUpdates } from './useLiveUpdates';

function Probe({ userId }: { userId: number | undefined }) {
  return <LiveBadge status={useLiveUpdates(userId)} />;
}

function setup({ userId }: { userId: number | undefined } = { userId: 2 }) {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <Probe userId={userId} />
    </QueryClientProvider>,
  );
  const keys = () => invalidate.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey));
  return { ...view, invalidate, keys, queryClient };
}

const hub = () => {
  const latest = fakeHubs.at(-1);
  if (!latest) throw new Error('no connection was opened');
  return latest;
};

describe('live updates', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('connects while signed in and shows Live', async () => {
    setup();
    expect(screen.getByRole('status')).toHaveTextContent('Connecting');
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('Live');
  });

  it('refreshes once connected, as earlier changes were not pushed', async () => {
    const { keys } = setup();
    expect(keys()).toEqual([]);
    await act(async () => {});
    expect(keys()).toEqual(['["tasks"]', '["dashboard"]', '["task"]']);
  });

  it('opens nothing when nobody is signed in', () => {
    setup({ userId: undefined });
    expect(fakeHubs).toHaveLength(0);
  });

  it('refetches the lists, the dashboard and each changed task once per batch', async () => {
    const { keys, invalidate } = setup();
    await act(async () => {});
    invalidate.mockClear(); // the refresh on connect

    act(() => {
      hub().emit(TASK_CHANGED, { taskId: 7, kind: 'Updated' });
      hub().emit(TASK_CHANGED, { taskId: 7, kind: 'Updated' });
      hub().emit(TASK_CHANGED, { taskId: 9, kind: 'Deleted' });
    });
    expect(keys()).toEqual([]);

    act(() => vi.advanceTimersByTime(BATCH_MS));
    expect(keys()).toEqual(['["tasks"]', '["dashboard"]', '["task",7]', '["task",9]']);
  });

  it('ignores messages that are not task changes', async () => {
    const { keys, invalidate } = setup();
    await act(async () => {});
    invalidate.mockClear(); // the refresh on connect

    act(() => {
      hub().emit(TASK_CHANGED, { taskId: '7', kind: 'Updated' });
      hub().emit(TASK_CHANGED, { taskId: 7, kind: 'Hacked' });
      hub().emit(TASK_CHANGED, null);
      vi.advanceTimersByTime(BATCH_MS);
    });
    expect(keys()).toEqual([]);
  });

  it('asks the API whether the session still holds when the connection drops', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    setup();
    await act(async () => {});

    act(() => hub().dropAndReconnect());

    // A revoked token answers 401 here, and the app signs out (see the API client).
    expect(fetchMock).toHaveBeenCalledWith('/api/users/me', expect.anything());
  });

  it('shows Reconnecting, then refreshes everything it may have missed', async () => {
    const { keys, invalidate } = setup();
    await act(async () => {});
    invalidate.mockClear(); // the refresh on connect

    act(() => hub().dropAndReconnect());
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting');

    act(() => hub().reconnect());
    expect(screen.getByRole('status')).toHaveTextContent('Live');
    expect(keys()).toEqual(['["tasks"]', '["dashboard"]', '["task"]']);
  });

  it('shows Offline when the connection drops for good, and keeps trying', async () => {
    const { keys, invalidate } = setup();
    await act(async () => {});
    const connection = hub();

    // Automatic reconnect gave up, and the next attempt fails too.
    connection.failStart = true;
    act(() => connection.close());
    expect(screen.getByRole('status')).toHaveTextContent('Offline');
    await act(async () => vi.advanceTimersByTime(retryDelay({ previousRetryCount: 0 })));
    expect(screen.getByRole('status')).toHaveTextContent('Offline');

    // The server is back: the following attempt succeeds.
    connection.failStart = false;
    invalidate.mockClear();
    await act(async () => vi.advanceTimersByTime(retryDelay({ previousRetryCount: 1 })));
    expect(screen.getByRole('status')).toHaveTextContent('Live');
    expect(keys()).toEqual(['["tasks"]', '["dashboard"]', '["task"]']);
  });

  it('closes the connection on sign-out', async () => {
    const { rerender, queryClient } = setup();
    await act(async () => {});
    const connection = hub();

    rerender(
      <QueryClientProvider client={queryClient}>
        <Probe userId={undefined} />
      </QueryClientProvider>,
    );
    await act(async () => {});
    expect(connection.state).toBe('Disconnected');
  });
});

describe('task change messages', () => {
  it('accepts only a positive whole task id and a known kind', () => {
    expect(isTaskChangedMessage({ taskId: 3, kind: 'Created' })).toBe(true);
    expect(isTaskChangedMessage({ taskId: 0, kind: 'Created' })).toBe(false);
    expect(isTaskChangedMessage({ taskId: 1.5, kind: 'Created' })).toBe(false);
    expect(isTaskChangedMessage({ taskId: 3 })).toBe(false);
    expect(isTaskChangedMessage('3')).toBe(false);
  });

  it('retries quickly at first, then every 30 seconds', () => {
    expect([0, 1, 2, 3, 4, 50].map((n) => retryDelay({ previousRetryCount: n }))).toEqual([
      0, 2000, 5000, 10000, 30000, 30000,
    ]);
  });
});
