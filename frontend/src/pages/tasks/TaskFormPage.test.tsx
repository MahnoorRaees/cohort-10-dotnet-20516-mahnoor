import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ayesha, json, makeTask, mockApi, problem, renderApp, sara, signInAs } from '../../test/utils';

const categories = [{ id: 3, name: 'Work', description: null }];

describe('New task', () => {
  it('checks the fields before sending anything', async () => {
    signInAs(sara);
    const fetchMock = mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/categories': () => json(categories),
    });
    renderApp('/tasks/new');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'ab');
    await userEvent.type(screen.getByLabelText('Due date'), '2020-01-01');
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(screen.getByText('Title must be 3 to 200 characters.')).toBeInTheDocument();
    expect(screen.getByText('Due date cannot be in the past.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('creates a task assigned to its creator, then opens it', async () => {
    signInAs(sara);
    let sent: Record<string, unknown> = {};
    const created = makeTask({ id: 12, title: 'Book the venue' });
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/categories': () => json(categories),
      'POST /api/tasks': (_url, init) => {
        sent = JSON.parse(String(init.body)) as Record<string, unknown>;
        return json(created, 201);
      },
      'GET /api/tasks/12': () => json(created),
      'GET /api/tasks/12/activity': () => json([]),
    });
    renderApp('/tasks/new');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), '  Book the venue  ');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'Critical');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Category' }), '3');
    expect(screen.getByRole('combobox', { name: 'Assign to' })).toHaveValue(String(sara.id));
    // A regular user's new task is always theirs: the API assigns it to them, so "Unassigned" is not offered.
    expect(screen.getAllByRole('option', { name: /Ali|Unassigned/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));

    expect(await screen.findByRole('heading', { name: 'Book the venue', level: 1 })).toBeInTheDocument();
    expect(sent).toEqual({
      title: 'Book the venue',
      description: null,
      priority: 'Critical',
      dueDate: null,
      categoryId: 3,
      assignedToUserId: sara.id,
    });
  });

  it('lets an admin assign anyone, and shows field errors from the server', async () => {
    signInAs(ayesha);
    mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/categories': () => json(categories),
      'GET /api/users': () => json([ayesha, sara]),
      'POST /api/tasks': () =>
        problem(400, 'One or more validation errors occurred.', { errors: { Title: ['Title is taken.'] } }),
    });
    renderApp('/tasks/new');
    const assignee = await screen.findByRole('combobox', { name: 'Assign to' });
    expect(assignee).toHaveValue('');
    await userEvent.selectOptions(assignee, String(sara.id));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Team offsite');
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByText('Title is taken.')).toBeInTheDocument();
  });
});

describe('Edit task', () => {
  const task = makeTask({
    id: 7,
    title: 'Write the report',
    dueDate: '2020-05-01T00:00:00',
    isOverdue: true,
    updatedAt: '2026-12-15T10:00:00',
  });

  it('keeps an old due date that was not changed, and saves every field', async () => {
    signInAs(sara);
    let sent: Record<string, unknown> = {};
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/categories': () => json(categories),
      'GET /api/tasks/7': () => json(task),
      'GET /api/tasks/7/activity': () => json([]),
      'PUT /api/tasks/7': (_url, init) => {
        sent = JSON.parse(String(init.body)) as Record<string, unknown>;
        return json({ ...task, title: 'Write the final report', updatedAt: '2026-12-16T10:00:00' });
      },
    });
    renderApp('/tasks/7/edit');
    const title = await screen.findByRole('textbox', { name: 'Title' });
    expect(title).toHaveValue('Write the report');
    await userEvent.clear(title);
    await userEvent.type(title, 'Write the final report');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'InProgress');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(sent.title).toBe('Write the final report'));
    expect(sent).toMatchObject({
      status: 'InProgress',
      dueDate: '2020-05-01',
      categoryId: 3,
      assignedToUserId: sara.id,
    });
  });

  it('does not save over a change someone else made meanwhile', async () => {
    signInAs(sara);
    let version = task;
    let puts = 0;
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/categories': () => json(categories),
      'GET /api/tasks/7': () => json(version),
      'PUT /api/tasks/7': (_url, init) => {
        // Like the API: a save based on an older revision is refused.
        const body = JSON.parse(String(init.body)) as { expectedRevision: number };
        if (body.expectedRevision !== version.revision)
          return problem(409, 'This task was changed by someone else. Reload it and try again.');
        puts++;
        return json(version);
      },
    });
    renderApp('/tasks/7/edit');
    const title = await screen.findByRole('textbox', { name: 'Title' });
    version = { ...task, title: 'Renamed by Ayesha', updatedAt: '2026-12-16T09:00:00', revision: 1 };
    await userEvent.type(title, ' v2');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Someone else changed this task while you were editing.',
    );
    expect(puts).toBe(0);

    await userEvent.click(screen.getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Renamed by Ayesha'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(puts).toBe(1));
  });

  it('says so when the form options cannot be loaded, instead of showing empty lists', async () => {
    signInAs(sara);
    let fail = true;
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/categories': () => (fail ? problem(500, 'Server error') : json(categories)),
    });
    renderApp('/tasks/new');
    expect(
      await screen.findByRole('heading', { name: 'We could not load the form options' }),
    ).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('textbox', { name: 'Title' })).toBeInTheDocument();
  });

  it('refuses to save a task loaded without a revision, so no stale save goes out', async () => {
    signInAs(sara);
    let puts = 0;
    // As an older API would send it: the same task, but with no revision field.
    const withoutRevision: Partial<typeof task> = { ...task };
    delete withoutRevision.revision;
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/categories': () => json(categories),
      'GET /api/tasks/7': () => json(withoutRevision),
      'PUT /api/tasks/7': () => {
        puts++;
        return json(task);
      },
    });
    renderApp('/tasks/7/edit');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), ' v2');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('its version is missing');
    expect(puts).toBe(0);
  });

  it('does not offer the form to someone who may not edit', async () => {
    signInAs(sara);
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/categories': () => json(categories),
      'GET /api/tasks/7': () =>
        json({ ...task, permissions: { canEdit: false, canChangeStatus: true, canDelete: false } }),
    });
    renderApp('/tasks/7/edit');
    expect(await screen.findByRole('heading', { name: 'You cannot edit this task' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });
});
