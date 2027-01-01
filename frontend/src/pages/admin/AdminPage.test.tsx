import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Category, User } from '../../api/types';
import { ayesha, json, mockApi, problem, queryOf, renderApp, sara, signInAs } from '../../test/utils';

const bilal: User = {
  id: 3,
  fullName: 'Bilal Ahmed',
  email: 'bilal@example.com',
  role: 'User',
  createdAt: '2026-12-05T00:00:00Z',
};

describe('Admin · users', () => {
  it('lists users and only offers to remove regular users other than yourself', async () => {
    signInAs(ayesha);
    mockApi({ 'GET /api/users/me': () => json(ayesha), 'GET /api/users': () => json([ayesha, bilal, sara]) });
    renderApp('/admin');
    expect(await screen.findByText('Bilal Ahmed')).toBeInTheDocument();
    expect(screen.getByText('(you)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Bilal Ahmed' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Ayesha Khan' })).not.toBeInTheDocument();
  });

  it('searches after a pause and removes a user after confirming', async () => {
    signInAs(ayesha);
    let removed = false;
    const searches: (string | null)[] = [];
    mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/users': (url) => {
        searches.push(queryOf(url).get('search'));
        return json(removed ? [ayesha, sara] : [ayesha, bilal, sara]);
      },
      'DELETE /api/users/3': () => {
        removed = true;
        return new Response(null, { status: 204 });
      },
    });
    renderApp('/admin');
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Search users' }), 'bil');
    await waitFor(() => expect(searches.at(-1)).toBe('bil'));
    expect(searches).not.toContain('b');

    await userEvent.click(screen.getByRole('button', { name: 'Remove Bilal Ahmed' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Remove Bilal Ahmed?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove user' }));
    expect(await screen.findByText('Bilal Ahmed was removed and signed out everywhere.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Bilal Ahmed')).not.toBeInTheDocument());
  });

  it('shows the reason when the API refuses', async () => {
    signInAs(ayesha);
    mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/users': () => json([ayesha, bilal]),
      'DELETE /api/users/3': () => problem(403, 'The admin account cannot be deleted.'),
    });
    renderApp('/admin');
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Bilal Ahmed' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove user' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The admin account cannot be deleted.');
  });
});

describe('Admin · categories', () => {
  it('adds a category, and shows a duplicate name next to the field', async () => {
    signInAs(ayesha);
    let categories: Category[] = [{ id: 1, name: 'Work', description: 'Office tasks' }];
    let posts = 0;
    mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/categories': () => json(categories),
      'POST /api/categories': (_url, init) => {
        const body = JSON.parse(String(init.body)) as { name: string; description: string | null };
        if (++posts === 1) return problem(409, "A category named 'work' already exists.");
        categories = [...categories, { id: 2, ...body }];
        return json(categories[1], 201);
      },
    });
    renderApp('/admin?tab=categories');
    expect(await screen.findByText('Office tasks')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /New category/ }));
    const form = screen.getByRole('form', { name: 'New category' });
    await userEvent.type(within(form).getByLabelText('Name'), 'work');
    await userEvent.click(within(form).getByRole('button', { name: 'Add category' }));
    expect(await within(form).findByText("A category named 'work' already exists.")).toBeInTheDocument();

    await userEvent.clear(within(form).getByLabelText('Name'));
    await userEvent.type(within(form).getByLabelText('Name'), ' Study ');
    await userEvent.click(within(form).getByRole('button', { name: 'Add category' }));
    expect(await screen.findByText('“Study” was added.')).toBeInTheDocument();
    expect(await screen.findByText('Study')).toBeInTheDocument();
  });

  it('checks the name length before sending', async () => {
    signInAs(ayesha);
    const fetchMock = mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/categories': () => json([]),
    });
    renderApp('/admin?tab=categories');
    await userEvent.click(await screen.findByRole('button', { name: /New category/ }));
    await userEvent.type(screen.getByLabelText('Name'), ' a ');
    await userEvent.click(screen.getByRole('button', { name: 'Add category' }));
    expect(screen.getByText('Name must be 2 to 100 characters.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('edits and deletes a category', async () => {
    signInAs(ayesha);
    let categories = [{ id: 1, name: 'Work', description: null as string | null }];
    mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/categories': () => json(categories),
      'PUT /api/categories/1': (_url, init) => {
        categories = [
          { id: 1, ...(JSON.parse(String(init.body)) as { name: string; description: string | null }) },
        ];
        return json(categories[0]);
      },
      'DELETE /api/categories/1': () => {
        categories = [];
        return new Response(null, { status: 204 });
      },
    });
    renderApp('/admin?tab=categories');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Work' }));
    const name = screen.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Office');
    await userEvent.click(screen.getByRole('button', { name: 'Save category' }));
    expect(await screen.findByText('“Office” was saved.')).toBeInTheDocument();

    await userEvent.click(await screen.findByRole('button', { name: 'Delete Office' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete category' }));
    expect(await screen.findByText('“Office” was deleted.')).toBeInTheDocument();
    expect(await screen.findByText(/No categories yet/)).toBeInTheDocument();
  });

  it('does not close a newer form when an earlier save finishes', async () => {
    signInAs(ayesha);
    let finish!: (response: Response) => void;
    mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/categories': () => json([]),
      'POST /api/categories': () => new Promise<Response>((resolve) => (finish = resolve)),
    });
    renderApp('/admin?tab=categories');
    await userEvent.click(await screen.findByRole('button', { name: /New category/ }));
    await userEvent.type(screen.getByLabelText('Name'), 'Study');
    await userEvent.click(screen.getByRole('button', { name: 'Add category' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: /New category/ }));
    await userEvent.type(screen.getByLabelText('Name'), 'Draft');

    finish(json({ id: 2, name: 'Study', description: null }, 201));
    expect(await screen.findByText('“Study” was added.')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Draft');
  });

  it('keeps the list and an open form when a refresh fails', async () => {
    signInAs(ayesha);
    let down = false;
    const categories = [
      { id: 1, name: 'Work', description: null },
      { id: 2, name: 'Study', description: null },
    ];
    mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/categories': () => (down ? problem(500, 'Server error.') : json(categories)),
      'DELETE /api/categories/2': () => {
        down = true;
        return new Response(null, { status: 204 });
      },
    });
    renderApp('/admin?tab=categories');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Work' }));
    await userEvent.type(screen.getByLabelText('Name'), ' draft');
    await userEvent.click(screen.getByRole('button', { name: 'Delete Study' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete category' }));
    expect(await screen.findByText(/could not be refreshed/)).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Work draft');

    down = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/could not be refreshed/)).not.toBeInTheDocument());
  });
});
