import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { UNAUTHORIZED_EVENT } from '../api/client';
import { loadSession } from '../auth/session';
import { ayesha, json, mockApi, renderApp, sara, signInAs } from '../test/utils';

const stats = {
  scope: 'All',
  total: 0,
  pending: 0,
  inProgress: 0,
  completed: 0,
  overdue: 0,
  dueToday: 0,
  dueThisWeek: 0,
  completionRate: 0,
  byPriority: {},
  byCategory: [],
};

describe('AppShell', () => {
  it('shows the Admin link only to admins', async () => {
    signInAs(ayesha);
    mockApi({ 'GET /api/users/me': () => json(ayesha), 'GET /api/dashboard/stats': () => json(stats) });
    renderApp('/');
    expect(await screen.findAllByRole('link', { name: /admin/i })).not.toHaveLength(0);
    expect(screen.getByText('Admin · sees every task')).toBeInTheDocument();
  });

  it('shows the live-update status in the top bar', async () => {
    signInAs(sara);
    mockApi({ 'GET /api/users/me': () => json(sara), 'GET /api/dashboard/stats': () => json(stats) });
    renderApp('/');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Live'));
  });

  it('keeps users out of admin pages', async () => {
    signInAs(sara);
    mockApi({ 'GET /api/users/me': () => json(sara), 'GET /api/dashboard/stats': () => json(stats) });
    renderApp('/admin');
    expect(await screen.findByRole('heading', { name: /, Sara$/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
  });

  it('logs out and says so on the sign-in page', async () => {
    signInAs(sara);
    mockApi({ 'GET /api/users/me': () => json(sara), 'GET /api/dashboard/stats': () => json(stats) });
    renderApp('/profile');
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    const [logOut] = screen.getAllByRole('button', { name: /log out/i });
    if (!logOut) throw new Error('No log out button');
    await userEvent.click(logOut);
    expect(await screen.findByText('You have signed out.')).toBeInTheDocument();
    expect(loadSession()).toBeNull();
  });

  it('signs out when the server rejects the token', async () => {
    signInAs(sara);
    mockApi({ 'GET /api/users/me': () => json(sara), 'GET /api/dashboard/stats': () => json(stats) });
    renderApp('/');
    await screen.findByRole('heading', { name: /, Sara$/ });
    act(() => {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    });
    expect(await screen.findByText('Your session has ended. Please sign in again.')).toBeInTheDocument();
  });

  it('ignores a rejection for a token that is no longer the current one', async () => {
    signInAs(sara);
    mockApi({ 'GET /api/users/me': () => json(sara), 'GET /api/dashboard/stats': () => json(stats) });
    renderApp('/');
    await screen.findByRole('heading', { name: /, Sara$/ });
    act(() => {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: 'an-older-token' }));
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: null }));
    });
    expect(screen.getByRole('heading', { name: /, Sara$/ })).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: 'token-for-2' }));
    });
    expect(await screen.findByText('Your session has ended. Please sign in again.')).toBeInTheDocument();
  });

  it('refreshes the stored name from the server', async () => {
    signInAs(sara);
    mockApi({
      'GET /api/users/me': () => json({ ...sara, fullName: 'Sara Khan' }),
      'GET /api/dashboard/stats': () => json(stats),
    });
    renderApp('/');
    await waitFor(() => expect(loadSession()?.user.fullName).toBe('Sara Khan'));
    expect(await screen.findByText('Sara Khan')).toBeInTheDocument();
  });

  it('shows a not-found page for unknown addresses', async () => {
    signInAs(sara);
    mockApi({ 'GET /api/users/me': () => json(sara) });
    renderApp('/nowhere');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('cycles the appearance', async () => {
    signInAs(sara);
    mockApi({ 'GET /api/users/me': () => json(sara), 'GET /api/dashboard/stats': () => json(stats) });
    renderApp('/');
    await userEvent.click(await screen.findByRole('button', { name: /appearance: system/i }));
    expect(document.documentElement.dataset.theme).toBe('light');
    await userEvent.click(screen.getByRole('button', { name: /appearance: light/i }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    await userEvent.click(screen.getByRole('button', { name: /appearance: dark/i }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
