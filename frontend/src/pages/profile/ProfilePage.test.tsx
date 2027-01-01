import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { UNAUTHORIZED_EVENT } from '../../api/client';
import { loadSession } from '../../auth/session';
import { authResponse, json, mockApi, problem, renderApp, sara, signInAs } from '../../test/utils';

const stats = {
  scope: 'Mine',
  total: 8,
  pending: 2,
  inProgress: 1,
  completed: 5,
  overdue: 1,
  dueToday: 0,
  dueThisWeek: 0,
  completionRate: 62.5,
  byPriority: {},
  byCategory: [],
};

function base(extra: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({
    'GET /api/users/me': () => json(sara),
    'GET /api/dashboard/stats': () => json(stats),
    ...extra,
  });
}

/** A response the test sends when it is ready. */
function deferred() {
  let send!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => (send = resolve));
  return { response, send };
}

async function submitNewPassword() {
  await userEvent.type(await screen.findByLabelText('Current password'), 'Password123');
  await userEvent.type(screen.getByLabelText('New password'), 'NewPass456');
  await userEvent.type(screen.getByLabelText('Confirm new password'), 'NewPass456');
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
}

const rejectToken = (token: string) =>
  act(() => void window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: token })));

describe('ProfilePage', () => {
  it('shows the account and a summary of the tasks', async () => {
    signInAs(sara);
    base();
    renderApp('/profile');
    expect(await screen.findByRole('heading', { name: 'Sara Ali' })).toBeInTheDocument();
    expect(screen.getAllByText('sara@example.com').length).toBeGreaterThan(0);
    expect(await screen.findByText('63%')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '3' })).toHaveAttribute('href', '/tasks');
  });

  it('saves a new name and shows it everywhere', async () => {
    signInAs(sara);
    let sent: unknown;
    base({
      'PUT /api/users/me': (_url, init) => {
        sent = JSON.parse(String(init.body));
        return json({ ...sara, fullName: 'Sara Khan' });
      },
    });
    renderApp('/profile');
    const name = await screen.findByLabelText('Full name');
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, '  Sara Khan ');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByText('Your name was saved.')).toBeInTheDocument();
    expect(sent).toEqual({ fullName: 'Sara Khan' });
    expect(loadSession()?.user.fullName).toBe('Sara Khan');
    expect(screen.getByRole('link', { name: 'Your profile, Sara Khan' })).toBeInTheDocument();
  });

  it('keeps what was typed while the name was being saved', async () => {
    signInAs(sara);
    const save = deferred();
    base({ 'PUT /api/users/me': () => save.response });
    renderApp('/profile');
    const name = await screen.findByLabelText('Full name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Sara Khan');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await userEvent.type(name, ' Malik');
    save.send(json({ ...sara, fullName: 'Sara Khan' }));
    expect(await screen.findByText('Your name was saved.')).toBeInTheDocument();
    expect(name).toHaveValue('Sara Khan Malik');
  });

  it('checks the new password before sending it', async () => {
    signInAs(sara);
    const fetchMock = base();
    renderApp('/profile');
    await userEvent.type(await screen.findByLabelText('Current password'), 'Password123');
    await userEvent.type(screen.getByLabelText('New password'), 'short');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'other');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(screen.getByText('Password must be 8 to 64 characters.')).toBeInTheDocument();
    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/password'))).toBe(false);
  });

  it('changes the password and keeps this tab signed in with the new token', async () => {
    signInAs(sara);
    let sent: unknown;
    base({
      'POST /api/users/me/password': (_url, init) => {
        sent = JSON.parse(String(init.body));
        return json({ ...authResponse(sara), token: 'brand-new-token' });
      },
    });
    renderApp('/profile');
    await userEvent.type(await screen.findByLabelText('Current password'), 'Password123');
    await userEvent.type(screen.getByLabelText('New password'), 'NewPass456');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'NewPass456');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText(/Every other device has been signed out/)).toBeInTheDocument();
    expect(sent).toEqual({ currentPassword: 'Password123', newPassword: 'NewPass456' });
    expect(loadSession()?.token).toBe('brand-new-token');
    expect(screen.getByLabelText('New password')).toHaveValue('');
  });

  it('stays signed in when the old token is rejected before the new one arrives', async () => {
    signInAs(sara);
    const change = deferred();
    base({ 'POST /api/users/me/password': () => change.response });
    renderApp('/profile');
    await submitNewPassword();
    rejectToken('token-for-2');
    expect(loadSession()).not.toBeNull();

    change.send(json({ ...authResponse(sara), token: 'brand-new-token' }));
    expect(await screen.findByText(/Every other device has been signed out/)).toBeInTheDocument();
    expect(loadSession()?.token).toBe('brand-new-token');
  });

  it('signs out when the token is rejected and the password change fails', async () => {
    signInAs(sara);
    const change = deferred();
    base({ 'POST /api/users/me/password': () => change.response });
    renderApp('/profile');
    await submitNewPassword();
    rejectToken('token-for-2');
    change.send(problem(500, 'Server error.'));
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(loadSession()).toBeNull();
  });

  it('does not bring the session back when the user signs out during the change', async () => {
    signInAs(sara);
    const change = deferred();
    base({ 'POST /api/users/me/password': () => change.response });
    renderApp('/profile');
    await submitNewPassword();
    const [logOut] = screen.getAllByRole('button', { name: 'Log out' }); // sidebar and top bar
    await userEvent.click(logOut as HTMLElement);
    await act(async () => change.send(json({ ...authResponse(sara), token: 'brand-new-token' })));
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(loadSession()).toBeNull();
  });

  it('does not let an unfinished change protect the next session', async () => {
    signInAs(sara);
    const change = deferred();
    base({
      'POST /api/users/me/password': () => change.response,
      'POST /api/auth/login': () => json({ ...authResponse(sara), token: 'second-session' }),
    });
    renderApp('/profile');
    await submitNewPassword();
    const [logOut] = screen.getAllByRole('button', { name: 'Log out' });
    await userEvent.click(logOut as HTMLElement);
    await userEvent.type(await screen.findByLabelText('Email'), 'sara@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Password123');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(loadSession()?.token).toBe('second-session'));

    // The first session's password change is still waiting, but this 401 is about the new session.
    rejectToken('second-session');
    expect(loadSession()).toBeNull();
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('clears the current password after a wrong one and waits when rate limited', async () => {
    signInAs(sara);
    let calls = 0;
    base({
      'POST /api/users/me/password': () =>
        ++calls === 1
          ? problem(400, 'The current password is incorrect.')
          : problem(429, 'Too many attempts.', {}, { 'Retry-After': '30' }),
    });
    renderApp('/profile');
    const current = await screen.findByLabelText('Current password');
    await userEvent.type(current, 'Wrong123x');
    await userEvent.type(screen.getByLabelText('New password'), 'NewPass456');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'NewPass456');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('The current password is incorrect.')).toBeInTheDocument();
    expect(current).toHaveValue('');

    await userEvent.type(current, 'Again123x');
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Try again in \d+s/ })).toBeDisabled());
    // A rate limit is not an ended session.
    expect(loadSession()).not.toBeNull();
  });
});
