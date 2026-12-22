import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { loadSession } from '../../auth/session';
import { authResponse, json, mockApi, problem, renderApp, sara } from '../../test/utils';

const stats = {
  scope: 'Mine',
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

describe('LoginPage', () => {
  it('sends signed-out visitors to sign in', async () => {
    renderApp('/tasks');
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it('checks the form before calling the API', async () => {
    const fetchMock = mockApi({});
    renderApp('/login');
    await userEvent.click(screen.getByRole('button', { name: /^sign in/i }));
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signs in, stores the session and returns to the page asked for', async () => {
    const fetchMock = mockApi({
      'POST /api/auth/login': () => json(authResponse(sara)),
      'GET /api/users/me': () => json(sara),
      'GET /api/dashboard/stats': () => json(stats),
    });
    renderApp('/');
    await userEvent.type(await screen.findByLabelText('Email'), ' sara@example.com ');
    await userEvent.type(screen.getByLabelText('Password'), 'Demo1234');
    await userEvent.click(screen.getByRole('button', { name: /^sign in/i }));

    expect(await screen.findByRole('heading', { name: /, Sara$/ })).toBeInTheDocument();
    expect(loadSession()?.user.email).toBe('sara@example.com');
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ email: 'sara@example.com', password: 'Demo1234' });
  });

  it('shows one message for a wrong email or password and clears the password', async () => {
    mockApi({ 'POST /api/auth/login': () => problem(401, 'Invalid email or password.') });
    renderApp('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'sara@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: /^sign in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(loadSession()).toBeNull();
  });

  it('links the tabs to the form and locks them while a request is pending', async () => {
    let finish: (response: Response) => void = () => undefined;
    mockApi({
      'POST /api/auth/login': () => new Promise<Response>((resolve) => (finish = resolve)),
    });
    renderApp('/login');
    const signInTab = screen.getByRole('tab', { name: 'Sign in' });
    expect(screen.getByRole('tabpanel', { name: 'Sign in' })).toHaveAttribute('id', 'auth-panel');
    expect(signInTab).toHaveAttribute('aria-controls', 'auth-panel');

    await userEvent.type(screen.getByLabelText('Email'), 'sara@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: /^sign in/i }));
    expect(screen.getByRole('tab', { name: 'Create account' })).toBeDisabled();

    finish(problem(401, 'Invalid email or password.'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
    expect(screen.getByRole('tab', { name: 'Create account' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it('locks the button while the server asks to wait', async () => {
    mockApi({
      'POST /api/auth/login': () => problem(429, 'Too many attempts.', {}, { 'Retry-After': '30' }),
    });
    renderApp('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'sara@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: /^sign in/i }));
    expect(await screen.findByRole('button', { name: /try again in 30s/i })).toBeDisabled();
  });

  it('shows and hides the password', async () => {
    renderApp('/login');
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('creates an account and shows server field errors', async () => {
    mockApi({
      'POST /api/auth/register': () =>
        problem(409, 'An account with this email already exists.', {
          errors: { Email: ['That email is taken.'] },
        }),
    });
    renderApp('/login');
    await userEvent.click(screen.getByRole('tab', { name: 'Create account' }));
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Full name'), 'Sara Ali');
    await userEvent.type(screen.getByLabelText('Email'), 'sara@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'weak');
    expect(screen.getByText('A number').className).toBe('');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByText('Password must be 8 to 64 characters.')).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('Password'));
    await userEvent.type(screen.getByLabelText('Password'), 'Demo1234');
    expect(screen.getByText('A number')).toHaveClass('ok');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText('That email is taken.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('An account with this email already exists.');
  });

  it('signs up and lands on the dashboard', async () => {
    mockApi({
      'POST /api/auth/register': () => json(authResponse(sara), 201),
      'GET /api/users/me': () => json(sara),
      'GET /api/dashboard/stats': () => json(stats),
    });
    renderApp('/login');
    await userEvent.click(screen.getByRole('tab', { name: 'Create account' }));
    await userEvent.type(screen.getByLabelText('Full name'), 'Sara Ali');
    await userEvent.type(screen.getByLabelText('Email'), 'sara@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Demo1234');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    await waitFor(() => expect(loadSession()?.user.id).toBe(2));
    expect(await screen.findByText('Nothing is overdue or due today.')).toBeInTheDocument();
  });

  it('returns to the page that asked for sign-in', async () => {
    mockApi({
      'POST /api/auth/login': () => json(authResponse(sara)),
      'GET /api/users/me': () => json(sara),
    });
    renderApp('/profile');
    await userEvent.type(await screen.findByLabelText('Email'), 'sara@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Demo1234');
    await userEvent.click(screen.getByRole('button', { name: /^sign in/i }));
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument();
  });

  it('does not follow an off-site return address', async () => {
    mockApi({
      'POST /api/auth/login': () => json(authResponse(sara)),
      'GET /api/users/me': () => json(sara),
      'GET /api/dashboard/stats': () => json(stats),
    });
    renderApp('//evil.example');
    await userEvent.type(await screen.findByLabelText('Email'), 'sara@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'Demo1234');
    await userEvent.click(screen.getByRole('button', { name: /^sign in/i }));
    expect(await screen.findByRole('heading', { name: /, Sara$/ })).toBeInTheDocument();
  });
});
