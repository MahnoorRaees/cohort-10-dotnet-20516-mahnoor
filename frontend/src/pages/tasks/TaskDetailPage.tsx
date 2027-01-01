import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { tasksApi } from '../../api/tasks';
import { TASK_STATUSES, type TaskStatus } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { PriorityChip, StatusChip } from '../../components/TaskChips';
import { formatDateTime, formatDueDate, statusLabels } from '../../lib/tasks';
import { NotFoundPage } from '../NotFoundPage';
import { parseTaskId } from './taskForm';
import { changeErrorMessage, useChangeStatus, useRefreshTasks } from './useTaskMutations';
import './tasks.css';

export function TaskDetailPage() {
  const id = parseTaskId(useParams().id);
  return id === null ? <NotFoundPage /> : <TaskDetail id={id} />;
}

function TaskDetail({ id }: { id: number }) {
  const navigate = useNavigate();
  const refresh = useRefreshTasks();
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);

  const task = useQuery({ queryKey: ['task', id], queryFn: ({ signal }) => tasksApi.get(id, signal) });
  const activity = useQuery({
    queryKey: ['task', id, 'activity'],
    queryFn: ({ signal }) => tasksApi.activity(id, signal),
    enabled: task.isSuccess,
  });
  const changeStatus = useChangeStatus();
  const remove = useMutation({
    mutationFn: () => tasksApi.remove(id),
    onSuccess: async () => {
      await refresh();
      // Only a flag goes into history state: the browser keeps it after sign-out, so no task data is put there.
      void navigate('/tasks', { replace: true, state: { deleted: true } });
    },
    onError: (error) => {
      setConfirming(false);
      setMessage({ kind: 'error', text: changeErrorMessage(error) });
      void refresh(id);
    },
  });

  if (task.isPending) {
    return <div className="skeleton" style={{ height: 420 }} aria-busy="true" aria-label="Loading task" />;
  }
  if (task.isError) {
    if (task.error instanceof ApiError && task.error.status === 404) {
      // It was on screen a moment ago: someone deleted it or took away your access meanwhile.
      if (task.data) {
        return (
          <div className="panel surface state" role="alert">
            <h2>This task is no longer available</h2>
            <p className="muted">“{task.data.title}” was deleted, or it is no longer shared with you.</p>
            <Link to="/tasks" className="btn">
              Back to all tasks
            </Link>
          </div>
        );
      }
      return <NotFoundPage />;
    }
    return (
      <div className="panel surface state" role="alert">
        <h2>We could not load this task</h2>
        <p className="muted">{task.error.message}</p>
        <button type="button" className="btn" onClick={() => void task.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const t = task.data;
  const setStatus = (status: TaskStatus) => {
    if (status === t.status || changeStatus.isPending) return;
    setMessage(null);
    changeStatus.mutate(
      { task: t, status },
      {
        onSuccess: (saved) =>
          setMessage({ kind: 'ok', text: `Status changed to ${statusLabels[saved.status]}.` }),
        onError: (error) => setMessage({ kind: 'error', text: changeErrorMessage(error) }),
      },
    );
  };

  return (
    <div className="task-detail">
      <div className="pagehead">
        <div>
          <Link to="/tasks" className="back-link">
            <Icon name="back" /> All tasks
          </Link>
          <div className="chips">
            <StatusChip status={t.status} />
            <PriorityChip priority={t.priority} />
            {t.isOverdue ? <span className="chip p-Critical">Overdue</span> : null}
          </div>
          <h1>{t.title}</h1>
        </div>
        <div className="pagehead-actions">
          {t.permissions.canEdit ? (
            <Link to={`/tasks/${t.id}/edit`} className="btn">
              <Icon name="edit" /> Edit
            </Link>
          ) : null}
          {t.permissions.canDelete ? (
            <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>
              <Icon name="trash" /> Delete
            </button>
          ) : null}
        </div>
      </div>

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
          className="panel surface confirm rise"
          role="alertdialog"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-text"
        >
          <h2 id="confirm-title">Delete this task?</h2>
          <p id="confirm-text" className="muted">
            “{t.title}” will be removed from every list and from the dashboard, for everyone.
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setConfirming(false)} autoFocus>
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-primary btn-danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? 'Deleting…' : 'Delete task'}
            </button>
          </div>
        </div>
      ) : null}

      <div className="detail-grid">
        <section
          className="panel surface rise"
          style={{ ['--i' as string]: 1 }}
          aria-labelledby="about-title"
        >
          <h2 id="about-title" className="sr-only">
            Details
          </h2>
          {t.description ? (
            <p className="description">{t.description}</p>
          ) : (
            <p className="description muted">No description.</p>
          )}

          {t.permissions.canChangeStatus ? (
            <div className="status-pick">
              <h3>Status</h3>
              <div className="seg" role="group" aria-label="Change status">
                {TASK_STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={t.status === s}
                    disabled={changeStatus.isPending}
                    onClick={() => setStatus(s)}
                  >
                    {statusLabels[s]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <dl className="facts detail-facts">
            <div>
              <dt>Due</dt>
              <dd className={t.isOverdue ? 'overdue' : undefined}>{formatDueDate(t.dueDate)}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{t.category?.name ?? 'None'}</dd>
            </div>
            <div>
              <dt>Assigned to</dt>
              <dd>
                {t.assignedTo ? (
                  <span className="person">
                    <Avatar id={t.assignedTo.id} name={t.assignedTo.fullName} size={26} />
                    {t.assignedTo.fullName}
                  </span>
                ) : (
                  'Unassigned'
                )}
              </dd>
            </div>
            <div>
              <dt>Created by</dt>
              <dd>{t.createdBy?.fullName ?? 'Removed user'}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDateTime(t.createdAt)}</dd>
            </div>
            {t.completedAt ? (
              <div>
                <dt>Completed</dt>
                <dd>{formatDateTime(t.completedAt)}</dd>
              </div>
            ) : null}
          </dl>
        </section>

        <section
          className="panel surface rise"
          style={{ ['--i' as string]: 2 }}
          aria-labelledby="activity-title"
        >
          <div className="panel-head">
            <div>
              <h2 id="activity-title">Activity</h2>
              <p>Every change, newest first</p>
            </div>
          </div>
          {activity.isPending ? (
            <div className="skeleton" style={{ height: 120 }} aria-busy="true" />
          ) : activity.isError ? (
            <p className="form-error">{activity.error.message}</p>
          ) : activity.data.length === 0 ? (
            <p className="muted">No activity yet.</p>
          ) : (
            <ol className="timeline">
              {activity.data.map((entry) => (
                <li key={entry.id}>
                  <b>{entry.user?.fullName ?? 'Someone'}</b> <span>{entry.details}</span>
                  <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
