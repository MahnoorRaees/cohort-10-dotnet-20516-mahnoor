import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { categoriesApi } from '../../api/categories';
import { tasksApi } from '../../api/tasks';
import { TASK_STATUSES, type Task, type TaskStatus } from '../../api/types';
import { usersApi } from '../../api/users';
import { useAuth } from '../../auth/useAuth';
import { Icon } from '../../components/Icon';
import { readFilters, statusLabels, toQuery, writeFilters, type TaskFilters } from '../../lib/tasks';
import { ImportExport } from './ImportExport';
import { QuickAdd } from './QuickAdd';
import { TaskBoard } from './TaskBoard';
import { TaskTable } from './TaskTable';
import { TaskToolbar } from './TaskToolbar';
import { changeErrorMessage, useChangeStatus } from './useTaskMutations';
import './tasks.css';

function hasFilters(filters: TaskFilters): boolean {
  return Boolean(
    filters.search.trim() ||
    filters.status ||
    filters.priority ||
    filters.categoryId ||
    filters.assignedToUserId ||
    filters.overdue,
  );
}

export function TasksPage() {
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const deleted = (useLocation().state as { deleted?: unknown } | null)?.deleted;
  const [toolbarKey, setToolbarKey] = useState(0);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(() =>
    deleted === true ? { kind: 'ok', text: 'The task was deleted.' } : null,
  );

  const update = useCallback(
    (next: Partial<TaskFilters>) => {
      setParams(
        (current) => {
          const merged = { ...readFilters(current), ...next };
          // A new filter changes what is on each page, so start again from the first one.
          if (!('page' in next)) merged.page = 1;
          return writeFilters(merged);
        },
        { replace: 'search' in next },
      );
    },
    [setParams],
  );

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: ({ signal }) => categoriesApi.list(signal),
  });
  const users = useQuery({
    queryKey: ['users'],
    queryFn: ({ signal }) => usersApi.list(signal),
    enabled: isAdmin,
  });

  const board = filters.view === 'board';
  const columns: TaskStatus[] = filters.status ? [filters.status] : [...TASK_STATUSES];

  const boardQueries = useQueries({
    queries: columns.map((status) => {
      const query = toQuery(filters, isAdmin, status);
      return {
        queryKey: ['tasks', query],
        queryFn: ({ signal }: { signal: AbortSignal }) => tasksApi.list(query, signal),
        enabled: board,
      };
    }),
  });
  const listQuery = toQuery(filters, isAdmin);
  const list = useQuery({
    queryKey: ['tasks', listQuery],
    queryFn: ({ signal }) => tasksApi.list(listQuery, signal),
    enabled: !board,
    placeholderData: keepPreviousData,
  });

  const changeStatus = useChangeStatus();
  const move = (task: Task, status: TaskStatus) => {
    if (task.status === status || changeStatus.isPending) return;
    setNotice(null);
    changeStatus.mutate(
      { task, status },
      {
        onSuccess: (saved) =>
          setNotice({ kind: 'ok', text: `“${saved.title}” moved to ${statusLabels[saved.status]}.` }),
        onError: (error) => setNotice({ kind: 'error', text: changeErrorMessage(error) }),
      },
    );
  };

  const filtered = hasFilters(filters);
  const boardEmpty = board && boardQueries.every((q) => q.data && q.data.totalCount === 0);
  const listEmpty = !board && list.data?.totalCount === 0;

  return (
    <div className="tasks-page">
      <div className="pagehead rise">
        <div>
          <h1>Tasks</h1>
          <p>
            {isAdmin
              ? 'Every task in the team. Drag a card, or use its menu, to change its status.'
              : 'Tasks you created or that are assigned to you. Drag a card, or use its menu, to change its status.'}
          </p>
        </div>
        <div className="pagehead-actions">
          <div className="seg" role="group" aria-label="View">
            <button type="button" aria-pressed={board} onClick={() => update({ view: 'board' })}>
              <Icon name="board" /> Board
            </button>
            <button type="button" aria-pressed={!board} onClick={() => update({ view: 'list' })}>
              <Icon name="list" /> List
            </button>
          </div>
          <Link to="/tasks/new" className="btn btn-primary">
            <Icon name="plus" /> New task
          </Link>
        </div>
      </div>

      {categories.isError || (isAdmin && users.isError) ? (
        <p className="form-error" role="alert">
          Some filter options could not be loaded.{' '}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (categories.isError) void categories.refetch();
              if (users.isError) void users.refetch();
            }}
          >
            Try again
          </button>
        </p>
      ) : null}

      <div className="tasks-tools">
        <QuickAdd
          categories={categories.data ?? []}
          onCreated={(task) => setNotice({ kind: 'ok', text: `“${task.title}” added.` })}
        />
        <ImportExport
          query={toQuery(filters, isAdmin)}
          categories={categories.data ?? []}
          onNotice={setNotice}
        />
      </div>

      <TaskToolbar
        // A new key on "Clear filters" also drops a search the user typed but that was not sent yet.
        key={toolbarKey}
        filters={filters}
        categories={categories.data ?? []}
        users={isAdmin ? (users.data ?? []) : null}
        onChange={update}
      />

      <div aria-live="polite" className="live">
        {notice ? (
          <p
            className={notice.kind === 'ok' ? 'notice' : 'form-error'}
            role={notice.kind === 'error' ? 'alert' : undefined}
          >
            {notice.text}
          </p>
        ) : null}
      </div>

      {boardEmpty || listEmpty ? (
        <div className="panel glass state rise">
          {filtered ? (
            <>
              <h2>No tasks match these filters</h2>
              <p className="muted">Try a different search, or clear the filters to see every task.</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setToolbarKey((key) => key + 1);
                  setParams(writeFilters({ ...readFilters(new URLSearchParams()), view: filters.view }));
                }}
              >
                Clear filters
              </button>
            </>
          ) : (
            <>
              <h2>No tasks yet</h2>
              <p className="muted">Create your first task and it will show up here.</p>
              <Link to="/tasks/new" className="btn btn-primary">
                <Icon name="plus" /> New task
              </Link>
            </>
          )}
        </div>
      ) : board ? (
        <TaskBoard
          columns={columns.map((status, i) => ({
            status,
            result: boardQueries[i]?.data,
            isPending: boardQueries[i]?.isPending ?? true,
            error: boardQueries[i]?.error ?? null,
          }))}
          movingId={changeStatus.isPending ? (changeStatus.variables?.task.id ?? null) : null}
          onMove={move}
        />
      ) : list.isPending ? (
        <div className="skeleton" style={{ height: 320 }} aria-busy="true" aria-label="Loading tasks" />
      ) : list.isError ? (
        <div className="panel glass state" role="alert">
          <h2>We could not load your tasks</h2>
          <p className="muted">{list.error.message}</p>
          <button type="button" className="btn" onClick={() => void list.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <TaskTable result={list.data} onPage={(page) => update({ page })} />
      )}
    </div>
  );
}
