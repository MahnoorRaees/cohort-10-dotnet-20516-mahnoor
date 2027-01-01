import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { tasksApi } from '../../api/tasks';
import type { Task, TaskQuery, TaskStatus } from '../../api/types';
import { formatDueDate } from '../../lib/tasks';
import { changeErrorMessage, useChangeStatus } from '../tasks/useTaskMutations';

const SHOWN = 3;
const soonest = { sortBy: 'DueDate', sortDirection: 'Asc', page: 1, pageSize: SHOWN } as const;

interface Column {
  title: string;
  query: TaskQuery;
  all: string;
  empty: string;
  /** What the button does; without it the button opens the task. */
  next?: { verb: string; status: TaskStatus };
}

const columns: Column[] = [
  {
    title: 'Overdue',
    query: { overdue: true, ...soonest },
    all: '/tasks?overdue=true',
    empty: 'Nothing is late.',
  },
  {
    title: 'Rolling now',
    query: { status: 'InProgress', ...soonest },
    all: '/tasks?status=InProgress&sort=DueDate&dir=asc',
    empty: 'Nobody has started a task yet.',
    next: { verb: 'Complete', status: 'Completed' },
  },
  {
    title: 'Next to roll',
    query: { status: 'Pending', ...soonest },
    all: '/tasks?status=Pending&sort=DueDate&dir=asc',
    empty: 'No task is waiting.',
    next: { verb: 'Start', status: 'InProgress' },
  },
];

function details(task: Task): string {
  const who = task.assignedTo?.fullName ?? 'No owner';
  if (!task.dueDate) return `${who}, no due date`;
  return `${who}, ${task.isOverdue ? 'was due' : 'due'} ${formatDueDate(task.dueDate)}`;
}

/** What the team can move along right now, soonest due date first. */
export function NextMoves() {
  const [error, setError] = useState('');
  const change = useChangeStatus();
  const results = useQueries({
    queries: columns.map(({ query }) => ({
      queryKey: ['tasks', query],
      queryFn: ({ signal }: { signal: AbortSignal }) => tasksApi.list(query, signal),
    })),
  });

  const move = (task: Task, status: TaskStatus) => {
    if (change.isPending) return;
    setError('');
    change.mutate({ task, status }, { onError: (e) => setError(changeErrorMessage(e)) });
  };

  return (
    <>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="moves">
        {columns.map((column, i) => {
          const result = results[i];
          const id = `moves-${i}`;
          const total = result?.data?.totalCount ?? 0;
          return (
            <section key={column.title} aria-labelledby={id}>
              <h2 id={id}>{column.title}</h2>
              {!result || result.isPending ? (
                <div className="skeleton moves-wait" aria-busy="true" />
              ) : result.isError ? (
                <div className="state" role="alert">
                  <p className="form-error">{result.error.message}</p>
                  <button type="button" className="btn btn-sm" onClick={() => void result.refetch()}>
                    Try again
                  </button>
                </div>
              ) : result.data.items.length === 0 ? (
                <p className="moves-empty muted">{column.empty}</p>
              ) : (
                <ul className="rows">
                  {result.data.items.map((task) => (
                    <li key={task.id}>
                      <span className="row-text">
                        <Link to={`/tasks/${task.id}`}>{task.title}</Link>
                        <small className={task.isOverdue ? 'overdue' : undefined}>{details(task)}</small>
                      </span>
                      {column.next && task.permissions.canChangeStatus ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-label={`${column.next.verb} “${task.title}”`}
                          disabled={change.isPending}
                          onClick={() => column.next && move(task, column.next.status)}
                        >
                          {column.next.verb}
                        </button>
                      ) : (
                        <Link
                          to={`/tasks/${task.id}`}
                          className="btn btn-sm"
                          aria-label={`Open “${task.title}”`}
                        >
                          Open
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {total > SHOWN ? (
                <Link to={column.all} className="more">
                  See all {total}
                </Link>
              ) : null}
            </section>
          );
        })}
      </div>
    </>
  );
}
