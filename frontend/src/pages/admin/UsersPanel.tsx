import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import type { User } from '../../api/types';
import { usersApi } from '../../api/users';
import { useAuth } from '../../auth/useAuth';
import { Avatar } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { formatDateTime } from '../../lib/tasks';

const SEARCH_DELAY_MS = 300;
/** The API returns at most this many users per search. */
const USER_LIMIT = 200;

export function UsersPanel() {
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [confirming, setConfirming] = useState<User | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(typed.trim()), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const users = useQuery({
    queryKey: ['users', { search }],
    queryFn: ({ signal }) => usersApi.list(signal, search),
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (user: User) => usersApi.remove(user.id),
    onSuccess: (_data, user) =>
      setMessage({ kind: 'ok', text: `${user.fullName} was removed and signed out everywhere.` }),
    onError: (error) =>
      setMessage({
        kind: 'error',
        text: error instanceof ApiError ? error.message : 'Something went wrong. Please try again.',
      }),
    onSettled: () => {
      setConfirming(null);
      // Their tasks stay, but lists, assignee pickers and counts must not show them any more.
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['task'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  return (
    <section className="panel glass rise" aria-labelledby="users-title">
      <div className="panel-head">
        <div>
          <h2 id="users-title">Users</h2>
          <p>Removing a user signs them out everywhere. Their tasks stay.</p>
        </div>
      </div>
      <label className="input-wrap admin-search">
        <span className="sr-only">Search users</span>
        <Icon name="search" />
        <input
          className="input has-icon"
          type="search"
          placeholder="Search by name or email"
          maxLength={100}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>

      <div aria-live="polite" className="live">
        {message ? (
          <p
            className={message.kind === 'ok' ? 'notice' : 'form-error'}
            role={message.kind === 'error' ? 'alert' : undefined}
          >
            {message.text}
          </p>
        ) : null}
      </div>

      {confirming ? (
        <div
          className="confirm-box"
          role="alertdialog"
          aria-labelledby="remove-title"
          aria-describedby="remove-text"
        >
          <h3 id="remove-title">Remove {confirming.fullName}?</h3>
          <p id="remove-text" className="muted">
            {confirming.email} will be signed out on every device and will not be able to sign in again. Tasks
            they created or were assigned stay in place.
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setConfirming(null)} autoFocus>
              Keep user
            </button>
            <button
              type="button"
              className="btn btn-primary btn-danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate(confirming)}
            >
              {remove.isPending ? 'Removing…' : 'Remove user'}
            </button>
          </div>
        </div>
      ) : null}

      {users.isPending ? (
        <div className="skeleton" style={{ height: 240 }} aria-busy="true" aria-label="Loading users" />
      ) : users.isError ? (
        <div className="state" role="alert">
          <p className="form-error">{users.error.message}</p>
          <button type="button" className="btn" onClick={() => void users.refetch()}>
            Try again
          </button>
        </div>
      ) : users.data.length === 0 ? (
        <p className="muted">{search ? `No users match “${search}”.` : 'No users yet.'}</p>
      ) : (
        <>
          <ul className="user-list">
            {users.data.map((u) => {
              const isMe = u.id === me?.id;
              return (
                <li key={u.id}>
                  <Avatar id={u.id} name={u.fullName} size={40} />
                  <div className="user-text">
                    <b>
                      {u.fullName}
                      {isMe ? <span className="muted"> (you)</span> : null}
                    </b>
                    <span className="muted">{u.email}</span>
                  </div>
                  <span className={u.role === 'Admin' ? 'chip s-InProgress' : 'chip p-Low'}>{u.role}</span>
                  <span className="muted joined">Joined {formatDateTime(u.createdAt).split(',')[0]}</span>
                  {/* The API refuses to remove the admin or yourself, so neither gets the button. */}
                  {u.role !== 'Admin' && !isMe ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      aria-label={`Remove ${u.fullName}`}
                      onClick={() => {
                        setMessage(null);
                        setConfirming(u);
                      }}
                    >
                      <Icon name="trash" /> Remove
                    </button>
                  ) : (
                    <span />
                  )}
                </li>
              );
            })}
          </ul>
          {users.data.length >= USER_LIMIT ? (
            <p className="muted small">Showing the first {USER_LIMIT} users. Search to find someone else.</p>
          ) : null}
        </>
      )}
    </section>
  );
}
