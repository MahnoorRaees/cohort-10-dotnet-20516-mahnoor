import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { AdminOverview, MyOverview } from '../../api/types';
import { ayesha, json, mockApi, problem, renderApp, sara, signInAs } from '../../test/utils';

const stats = {
  scope: 'Mine',
  total: 10,
  pending: 3,
  inProgress: 2,
  completed: 5,
  overdue: 1,
  dueToday: 2,
  dueThisWeek: 4,
  completionRate: 50,
  byPriority: { Low: 1, Medium: 4, High: 3, Critical: 2 },
  byCategory: [],
};

const mine: MyOverview = {
  assignedToMeOpen: 4,
  createdByMeOpen: 2,
  completedLast7Days: 3,
  upNext: [
    {
      id: 7,
      title: 'Fix login bug',
      status: 'Pending',
      priority: 'High',
      dueDate: '2026-12-01T00:00:00',
      isOverdue: true,
    },
    { id: 8, title: 'Write docs', status: 'InProgress', priority: 'Low', dueDate: null, isOverdue: false },
  ],
  recentActivity: [
    {
      id: 1,
      taskId: 7,
      taskTitle: 'Fix login bug',
      action: 'Assigned',
      details: 'Assigned to Sara Ali',
      user: { id: 1, fullName: 'Ayesha Khan', email: 'admin@example.com' },
      createdAt: '2026-12-18T10:00:00Z',
    },
  ],
};

const team: AdminOverview = {
  users: { total: 5, admins: 1, users: 4, newLast7Days: 2 },
  unassignedOpen: 3,
  workload: [
    { userId: 2, fullName: 'Sara Ali', open: 4, inProgress: 1, overdue: 2, completedLast7Days: 1 },
    { userId: 3, fullName: 'Bilal Ahmed', open: 0, inProgress: 0, overdue: 0, completedLast7Days: 0 },
  ],
  recentActivity: [
    {
      id: 9,
      taskId: 11,
      taskTitle: 'Plan sprint',
      action: 'Created',
      details: 'Task created with priority Medium',
      user: { id: 2, fullName: 'Sara Ali', email: 'sara@example.com' },
      createdAt: '2026-12-18T09:00:00Z',
    },
  ],
};

describe('DashboardPage', () => {
  it('shows the counts, progress and priorities', async () => {
    signInAs(sara);
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/dashboard/stats': () => json(stats),
      'GET /api/dashboard/me': () => json(mine),
    });
    renderApp('/');
    expect(await screen.findByText('1 task overdue and 2 tasks due today.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pending: 3' })).toHaveAttribute('href', '/tasks?status=Pending');
    expect(screen.getByRole('link', { name: 'Overdue: 1' })).toHaveAttribute('href', '/tasks?overdue=true');
    expect(screen.getByRole('progressbar', { name: 'Completion rate' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    expect(screen.getByText('5 of 10 tasks completed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Critical: 2' })).toHaveAttribute(
      'href',
      '/tasks?priority=Critical',
    );
  });

  it('gives a user their own dashboard: my work, up next and activity', async () => {
    signInAs(sara);
    const fetchMock = mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/dashboard/stats': () => json(stats),
      'GET /api/dashboard/me': () => json(mine),
    });
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'My work' })).toBeInTheDocument();
    expect(screen.getByText('My dashboard')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Assigned to me: 4' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Done in the last 7 days: 3' })).toBeInTheDocument();

    const upNext = screen.getByRole('region', { name: 'Up next' });
    const first = within(upNext).getByRole('link', { name: /Fix login bug/ });
    expect(first).toHaveAttribute('href', '/tasks/7');
    expect(first).toHaveTextContent('Overdue');
    expect(within(upNext).getByRole('link', { name: /Write docs/ })).toHaveTextContent('No due date');

    const activity = screen.getByRole('region', { name: 'Recent activity' });
    expect(within(activity).getByText('Assigned to Sara Ali')).toBeInTheDocument();
    expect(within(activity).getByRole('link', { name: 'Fix login bug' })).toHaveAttribute('href', '/tasks/7');

    // A user never asks for the team view.
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/dashboard/admin'))).toBe(false);
    expect(screen.queryByRole('heading', { name: 'Team' })).not.toBeInTheDocument();
  });

  it('cheers when nothing is open', async () => {
    signInAs(sara);
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/dashboard/stats': () => json(stats),
      'GET /api/dashboard/me': () => json({ ...mine, upNext: [], recentActivity: [] }),
    });
    renderApp('/');
    expect(await screen.findByText('Nothing assigned to you is open. Nice work.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New task' })).toHaveAttribute('href', '/tasks/new');
    expect(screen.getByText('No changes to your tasks yet.')).toBeInTheDocument();
  });

  it('gives the admin a team dashboard: people, workload and activity', async () => {
    signInAs(ayesha);
    const fetchMock = mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/dashboard/stats': () => json({ ...stats, scope: 'All' }),
      'GET /api/dashboard/admin': () => json(team),
    });
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Team' })).toBeInTheDocument();
    expect(screen.getByText('Admin dashboard')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'People: 5' })).toHaveTextContent('1 admin · 4 users');
    expect(screen.getByRole('link', { name: 'Open and unassigned: 3' })).toBeInTheDocument();

    const workload = screen.getByRole('region', { name: 'Workload' });
    expect(within(workload).getByRole('link', { name: 'Sara Ali: 4 open tasks, 2 overdue' })).toHaveAttribute(
      'href',
      '/tasks?view=list&assignee=2',
    );
    expect(within(workload).getByText('2 late')).toBeInTheDocument();
    expect(
      within(workload).getByRole('link', { name: 'Bilal Ahmed: 0 open tasks, 0 overdue' }),
    ).toBeInTheDocument();

    const activity = screen.getByRole('region', { name: 'Recent activity' });
    expect(within(activity).getByRole('link', { name: 'Plan sprint' })).toHaveAttribute('href', '/tasks/11');

    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/dashboard/me'))).toBe(false);
    expect(screen.queryByRole('heading', { name: 'My work' })).not.toBeInTheDocument();
  });

  it('keeps the stats when the team view fails, and retries it on its own', async () => {
    signInAs(ayesha);
    let calls = 0;
    mockApi({
      'GET /api/users/me': () => json(ayesha),
      'GET /api/dashboard/stats': () => json({ ...stats, scope: 'All' }),
      'GET /api/dashboard/admin': () => (++calls === 1 ? problem(503, 'down') : json(team)),
    });
    renderApp('/');

    expect(
      await screen.findByRole('heading', { name: 'We could not load team overview' }),
    ).toBeInTheDocument();
    expect(screen.getByText('5 of 10 tasks completed')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Team' })).toBeInTheDocument();
  });

  it('offers a retry when the stats fail to load', async () => {
    signInAs(sara);
    let calls = 0;
    mockApi({
      'GET /api/users/me': () => json(sara),
      'GET /api/dashboard/stats': () =>
        ++calls === 1 ? problem(503, 'down') : json({ ...stats, total: 0, completed: 0 }),
      'GET /api/dashboard/me': () => json(mine),
    });
    renderApp('/');
    expect(
      await screen.findByRole('heading', { name: 'We could not load your dashboard' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('0 of 0 tasks completed')).toBeInTheDocument();
    expect(screen.getByText(/No tasks yet/)).toBeInTheDocument();
  });
});
