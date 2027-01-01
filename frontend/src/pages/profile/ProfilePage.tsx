import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../api/client';
import { dashboardApi } from '../../api/dashboard';
import { usersApi } from '../../api/users';
import { useAuth } from '../../auth/useAuth';
import { Avatar } from '../../components/Avatar';
import { PasswordField } from '../../components/PasswordField';
import { TextField } from '../../components/TextField';
import { formatDateTime } from '../../lib/tasks';
import { checkPassword, validateFullName, validateNewPassword } from '../../lib/validation';
import './profile.css';

type Message = { kind: 'ok' | 'error'; text: string } | null;

export function ProfilePage() {
  const { user, isAdmin } = useAuth();
  const stats = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: ({ signal }) => dashboardApi.stats(signal),
  });
  if (!user) return null;

  return (
    <div className="profile-page">
      <div className="pagehead">
        <div>
          <h1>Profile</h1>
          <p>Your details, your password and how your tasks are going.</p>
        </div>
      </div>

      <div className="profile-grid">
        <section
          className="panel surface profile-card rise"
          style={{ ['--i' as string]: 1 }}
          aria-label="Your account"
        >
          <Avatar id={user.id} name={user.fullName} size={72} />
          <div>
            <h2>{user.fullName}</h2>
            <p className="muted">{user.email}</p>
          </div>
          <dl className="facts profile-facts">
            <div>
              <dt>Role</dt>
              <dd>{user.role}</dd>
            </div>
            <div>
              <dt>Member since</dt>
              <dd>{formatDateTime(user.createdAt).split(',')[0]}</dd>
            </div>
          </dl>
          <p className="muted small">
            {isAdmin
              ? 'As an admin you see every task and can manage users and categories.'
              : 'You see the tasks you created and the ones assigned to you.'}
          </p>
          {stats.data ? (
            <dl className="facts profile-facts" aria-label={isAdmin ? 'Team tasks' : 'Your tasks'}>
              <div>
                <dt>{isAdmin ? 'Team tasks' : 'Your tasks'}</dt>
                <dd>{stats.data.total}</dd>
              </div>
              <div>
                <dt>Completed</dt>
                <dd>{Math.round(stats.data.completionRate)}%</dd>
              </div>
              <div>
                <dt>Overdue</dt>
                <dd className={stats.data.overdue ? 'overdue' : undefined}>{stats.data.overdue}</dd>
              </div>
              <div>
                <dt>Open</dt>
                <dd>
                  <Link to="/tasks">{stats.data.pending + stats.data.inProgress}</Link>
                </dd>
              </div>
            </dl>
          ) : null}
        </section>

        <div className="profile-forms">
          <NameForm />
          <PasswordForm />
        </div>
      </div>
    </div>
  );
}

function NameForm() {
  const { user, updateUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<Message>(null);

  const save = useMutation({
    mutationFn: (name: string) => usersApi.updateMe(name),
    onSuccess: (saved, sent) => {
      updateUser(saved);
      // Keep what the user typed while the request was pending.
      setFullName((typed) => (typed.trim() === sent ? saved.fullName : typed));
      setMessage({ kind: 'ok', text: 'Your name was saved.' });
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        setError(e.fieldErrors.fullName?.[0]);
        setMessage({ kind: 'error', text: e.message });
      } else setMessage({ kind: 'error', text: 'Something went wrong. Please try again.' });
    },
  });

  const unchanged = fullName.trim() === user?.fullName;
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending || unchanged) return;
    setMessage(null);
    const found = validateFullName(fullName);
    setError(found);
    if (!found) save.mutate(fullName.trim());
  };

  return (
    <form
      className="panel surface profile-form rise"
      style={{ ['--i' as string]: 2 }}
      onSubmit={onSubmit}
      noValidate
      aria-labelledby="name-title"
    >
      <div className="panel-head">
        <div>
          <h2 id="name-title">Your name</h2>
          <p>Shown on your tasks and to admins.</p>
        </div>
      </div>
      <TextField
        label="Full name"
        icon="user"
        autoComplete="name"
        maxLength={100}
        value={fullName}
        onChange={(e) => {
          setFullName(e.target.value);
          setError(undefined);
        }}
        error={error}
      />
      <p className="muted small">Your email address cannot be changed here.</p>
      {message ? (
        <p
          className={message.kind === 'ok' ? 'notice' : 'form-error'}
          role={message.kind === 'ok' ? 'status' : 'alert'}
        >
          {message.text}
        </p>
      ) : null}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={save.isPending || unchanged}>
          {save.isPending ? 'Saving…' : 'Save name'}
        </button>
      </div>
    </form>
  );
}

type PasswordErrors = Partial<Record<'current' | 'next' | 'confirm', string>>;

function PasswordForm() {
  const { user, rotateSession } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [message, setMessage] = useState<Message>(null);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const waitSeconds = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  // Counts down after the server says "too many attempts".
  useEffect(() => {
    if (waitUntil <= Date.now()) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= waitUntil) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [waitUntil]);

  const change = useMutation({
    // The old token is revoked by this; the tab stays signed in with the new one.
    mutationFn: () => rotateSession(() => usersApi.changePassword(current, next)),
    onSuccess: () => {
      setCurrent('');
      setNext('');
      setConfirm('');
      setMessage({ kind: 'ok', text: 'Your password was changed. Every other device has been signed out.' });
    },
    onError: (e) => {
      // Never keep a password in the form after a failed attempt.
      setCurrent('');
      if (e instanceof ApiError) {
        if (e.status === 429) {
          setWaitUntil(Date.now() + (e.retryAfterSeconds ?? 60) * 1000);
          setNow(Date.now());
        }
        setErrors({
          current: e.fieldErrors.currentPassword?.[0],
          next: e.fieldErrors.newPassword?.[0],
        });
        setMessage({ kind: 'error', text: e.message });
      } else setMessage({ kind: 'error', text: 'Something went wrong. Please try again.' });
    },
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (change.isPending || waitSeconds > 0) return;
    setMessage(null);
    const found: PasswordErrors = {
      current: !current
        ? 'Enter your current password.'
        : current.length > 128
          ? 'Password is too long.'
          : undefined,
      next:
        validateNewPassword(next) ??
        (next && next === current ? 'The new password must be different from the current one.' : undefined),
      confirm: confirm !== next ? 'The passwords do not match.' : undefined,
    };
    setErrors(found);
    if (!Object.values(found).some(Boolean)) change.mutate();
  };

  const rules = checkPassword(next);
  return (
    <form
      className="panel surface profile-form rise"
      style={{ ['--i' as string]: 3 }}
      onSubmit={onSubmit}
      noValidate
      aria-labelledby="password-title"
    >
      <div className="panel-head">
        <div>
          <h2 id="password-title">Change password</h2>
          <p>You stay signed in here; every other device is signed out.</p>
        </div>
      </div>
      {/* Lets password managers tie the new password to the right account. */}
      <input type="text" name="username" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
      <PasswordField
        label="Current password"
        autoComplete="current-password"
        maxLength={128}
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        error={errors.current}
      />
      <PasswordField
        label="New password"
        autoComplete="new-password"
        maxLength={64}
        value={next}
        onChange={(e) => setNext(e.target.value)}
        error={errors.next}
        hint={
          <span className="rules">
            <span className={rules.length ? 'ok' : undefined}>8 to 64 characters</span>
            <span className={rules.mixedCase ? 'ok' : undefined}>Upper and lower case</span>
            <span className={rules.digit ? 'ok' : undefined}>A number</span>
          </span>
        }
      />
      <PasswordField
        label="Confirm new password"
        autoComplete="new-password"
        maxLength={64}
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        error={errors.confirm}
      />
      {message ? (
        <p
          className={message.kind === 'ok' ? 'notice' : 'form-error'}
          role={message.kind === 'ok' ? 'status' : 'alert'}
        >
          {message.text}
        </p>
      ) : null}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={change.isPending || waitSeconds > 0}>
          {waitSeconds > 0
            ? `Try again in ${waitSeconds}s`
            : change.isPending
              ? 'Changing…'
              : 'Change password'}
        </button>
      </div>
    </form>
  );
}
