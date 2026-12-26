import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeHubs } from '../../test/fakeHub';
import { json, makeTask, mockApi, page, problem, renderApp, sara, signInAs } from '../../test/utils';

const task = makeTask({ id: 7, title: 'Write the report', description: 'Line one\nLine two' });
const activity = [
  {
    id: 2,
    action: 'StatusChanged',
    details: 'Status changed from Pending to InProgress',
    user: { id: sara.id, fullName: sara.fullName, email: sara.email },
    createdAt: '2026-12-12T10:00:00',
  },
  {
    id: 1,
    action: 'Created',
    details: 'Task created with priority High',
    user: null,
    createdAt: '2026-12-10T09:00:00',
  },
];

describe('TaskDetailPage', () => {
  it('says so when the open task is deleted by someone else', async () => {
    signInAs(sara);
    let deleted = false;
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/tasks/7': () => (deleted ? problem(404, 'Task 7 was not found.') : json(task)),
      'GET /api/tasks/7/activity': () => json(activity),
      'GET /api/tasks': () => json(page([])),
      'GET /api/dashboard/stats': () => json({}),
    });
    renderApp('/tasks/7');
    expect(await screen.findByRole('heading', { name: 'Write the report', level: 1 })).toBeInTheDocument();

    deleted = true;
    await waitFor(() => expect(fakeHubs.at(-1)?.handlers.size).toBe(1));
    act(() => fakeHubs.at(-1)?.emit('taskChanged', { taskId: 7, kind: 'Deleted' }));

    expect(
      await screen.findByRole('heading', { name: 'This task is no longer available' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/“Write the report” was deleted/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to all tasks' })).toHaveAttribute('href', '/tasks');
  });

  it('shows the task, its activity and the actions the user may take', async () => {
    signInAs(sara);
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/tasks/7': () => json(task),
      'GET /api/tasks/7/activity': () => json(activity),
    });
    renderApp('/tasks/7');
    expect(await screen.findByRole('heading', { name: 'Write the report', level: 1 })).toBeInTheDocument();
    expect(screen.getByText(/Line one/)).toBeInTheDocument();
    expect(screen.getByText('Work')).toBeInTheDocument();
    expect(await screen.findByText('Status changed from Pending to InProgress')).toBeInTheDocument();
    expect(screen.getByText('Someone')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Edit/ })).toHaveAttribute('href', '/tasks/7/edit');
    expect(screen.getByRole('button', { name: 'Pending' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('hides what the API does not allow', async () => {
    signInAs(sara);
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/tasks/7': () =>
        json({ ...task, permissions: { canEdit: false, canChangeStatus: false, canDelete: false } }),
      'GET /api/tasks/7/activity': () => json([]),
    });
    renderApp('/tasks/7');
    await screen.findByRole('heading', { name: 'Write the report', level: 1 });
    expect(screen.queryByRole('link', { name: /Edit/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Change status' })).not.toBeInTheDocument();
  });

  it('changes the status', async () => {
    signInAs(sara);
    let current = task;
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/tasks/7': () => json(current),
      'GET /api/tasks/7/activity': () => json(activity),
      'PATCH /api/tasks/7/status': () => {
        current = { ...task, status: 'Completed', completedAt: '2026-12-16T10:00:00' };
        return json(current);
      },
    });
    renderApp('/tasks/7');
    await userEvent.click(await screen.findByRole('button', { name: 'Completed' }));
    expect(await screen.findByText('Status changed to Completed.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Completed' })).toHaveAttribute('aria-pressed', 'true'),
    );
  });

  it('asks before deleting, then goes back to the list', async () => {
    signInAs(sara);
    let deleted = false;
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/tasks/7': () => json(task),
      'GET /api/tasks/7/activity': () => json([]),
      'DELETE /api/tasks/7': () => {
        deleted = true;
        return new Response(null, { status: 204 });
      },
      'GET /api/categories': () => json([]),
      'GET /api/tasks': () => json(page([], 1, 100)),
    });
    renderApp('/tasks/7');
    await userEvent.click(await screen.findByRole('button', { name: /Delete/ }));
    expect(screen.getByRole('alertdialog', { name: 'Delete this task?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(deleted).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: /Delete/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete task' }));
    expect(await screen.findByText('The task was deleted.')).toBeInTheDocument();
    expect(deleted).toBe(true);
  });

  it('shows "not found" for a task the user cannot see, and for a malformed id', async () => {
    signInAs(sara);
    const fetchMock = mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/tasks/99': () => problem(404, 'Task 99 was not found.'),
    });
    const first = renderApp('/tasks/99');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    first.unmount();

    renderApp('/tasks/1abc');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('1abc'))).toBe(false);
  });
});
