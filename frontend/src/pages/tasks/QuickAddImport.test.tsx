import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { json, makeTask, mockApi, page, problem, queryOf, renderApp, sara, signInAs } from '../../test/utils';

const categories = [{ id: 3, name: 'Work', description: null }];

function api(extra: Record<string, (url: string, init: RequestInit) => Response | Promise<Response>> = {}) {
  return mockApi({
    'GET /api/users/me': () => json(sara),
    'GET /api/categories': () => json(categories),
    'GET /api/tasks': () => json(page([], 1, 100)),
    ...extra,
  });
}

describe('Quick add', () => {
  it('shows what it understood and creates the task', async () => {
    signInAs(sara);
    let sent: unknown;
    api({
      'POST /api/tasks': (_url, init) => {
        sent = JSON.parse(String(init.body));
        return json(makeTask({ id: 9, title: 'Send the report' }), 201);
      },
    });
    renderApp('/tasks');

    const input = await screen.findByRole('textbox', { name: 'Quick add a task' });
    await userEvent.type(input, 'Send the report !high #work');
    const form = screen.getByRole('form', { name: 'Quick add a task' });
    expect(within(form).getByText('Send the report')).toBeInTheDocument();
    expect(within(form).getByText('High')).toBeInTheDocument();
    expect(within(form).getByText('Work')).toBeInTheDocument();

    await userEvent.click(within(form).getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('“Send the report” added.')).toBeInTheDocument();
    expect(sent).toEqual({
      title: 'Send the report',
      description: null,
      priority: 'High',
      dueDate: null,
      categoryId: 3,
      assignedToUserId: null,
    });
    expect(input).toHaveValue('');
  });

  it('will not send a title that is too short, and shows server errors', async () => {
    signInAs(sara);
    api({ 'POST /api/tasks': () => problem(400, 'Due date cannot be in the past.') });
    renderApp('/tasks');

    const input = await screen.findByRole('textbox', { name: 'Quick add a task' });
    await userEvent.type(input, 'ab !low');
    expect(screen.getByRole('alert')).toHaveTextContent('Add a title of at least 3 characters.');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();

    await userEvent.type(input, 'c and more');
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText('Due date cannot be in the past.')).toBeInTheDocument();
  });
});

describe('Export and import', () => {
  it('exports the tasks the current filters show', async () => {
    signInAs(sara);
    const createUrl = vi.fn(() => 'blob:tasks');
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revoke }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const fetchMock = api({
      'GET /api/tasks/export': () =>
        new Response('Id,Title\r\n', {
          headers: {
            'Content-Type': 'text/csv',
            'Content-Disposition': 'attachment; filename=tasks-2026-12-23.csv',
            'X-Export-Truncated': 'false',
          },
        }),
    });
    renderApp('/tasks?priority=High&view=list');

    await userEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));

    expect(await screen.findByText('Exported tasks-2026-12-23.csv.')).toBeInTheDocument();
    expect(click).toHaveBeenCalled();
    const exportUrl = fetchMock.mock.calls.map(([url]) => String(url)).find((url) => url.includes('/export'));
    const query = queryOf(exportUrl ?? '');
    expect(query.get('priority')).toBe('High');
    expect(query.has('page')).toBe(false);
    expect(query.has('pageSize')).toBe(false);
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:tasks'));
    click.mockRestore();
  });

  it('warns when the export was cut at the limit', async () => {
    signInAs(sara);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    api({
      'GET /api/tasks/export': () =>
        new Response('Id\r\n', { headers: { 'Content-Type': 'text/csv', 'X-Export-Truncated': 'true' } }),
    });
    renderApp('/tasks');
    await userEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText(/first 5,000 tasks only/)).toBeInTheDocument();
    click.mockRestore();
  });

  it('previews a file, imports the good rows and reports the rest', async () => {
    signInAs(sara);
    const created: unknown[] = [];
    api({
      'POST /api/tasks': (_url, init) => {
        const body = JSON.parse(String(init.body)) as { title: string };
        if (body.title === 'Server says no') return problem(400, 'Category does not exist.');
        created.push(body);
        return json(makeTask({ title: body.title }), 201);
      },
    });
    renderApp('/tasks');

    await userEvent.click(await screen.findByRole('button', { name: 'Import CSV' }));
    const panel = screen.getByRole('region', { name: 'Import tasks from a CSV file' });
    const csv = 'Title,Priority,Category\r\nWrite report,High,Work\r\nno,,\r\nServer says no,,\r\n';
    await userEvent.upload(
      within(panel).getByLabelText('Choose a .csv file'),
      new File([csv], 'tasks.csv', { type: 'text/csv' }),
    );

    expect(await within(panel).findByText(/ready to import/)).toHaveTextContent(
      '2 tasks ready to import, 1 line with problems (left out).',
    );
    expect(within(panel).getByText('Line 3: Title must be 3 to 200 characters.')).toBeInTheDocument();
    expect(within(panel).getByText('High · No due date · Work')).toBeInTheDocument();

    await userEvent.click(within(panel).getByRole('button', { name: 'Import 2 tasks' }));

    expect(await within(panel).findByText('Finished: 1 of 2 added, 1 failed.')).toBeInTheDocument();
    expect(within(panel).getByText('Line 4: Category does not exist.')).toBeInTheDocument();
    expect(created).toEqual([
      {
        title: 'Write report',
        description: null,
        priority: 'High',
        dueDate: null,
        categoryId: 3,
        assignedToUserId: null,
      },
    ]);
    await userEvent.click(within(panel).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Import tasks from a CSV file' })).not.toBeInTheDocument();
  });

  it('closes with a summary when every row was imported, and refuses large files', async () => {
    signInAs(sara);
    api({ 'POST /api/tasks': () => json(makeTask(), 201) });
    renderApp('/tasks');

    await userEvent.click(await screen.findByRole('button', { name: 'Import CSV' }));
    const pick = screen.getByLabelText('Choose a .csv file');
    await userEvent.upload(pick, new File(['x'.repeat(600 * 1024)], 'big.csv', { type: 'text/csv' }));
    expect(await screen.findByText('The file is larger than 512 KB.')).toBeInTheDocument();

    await userEvent.upload(pick, new File(['Title\r\nOne task\r\n'], 'one.csv', { type: 'text/csv' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Import 1 task' }));
    expect(await screen.findByText('Imported 1 task.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Import tasks from a CSV file' })).not.toBeInTheDocument();
  });
});
