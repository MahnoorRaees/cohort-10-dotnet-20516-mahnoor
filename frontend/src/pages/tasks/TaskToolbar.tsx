import { useEffect, useState } from 'react';
import { TASK_PRIORITIES, TASK_SORT_FIELDS, TASK_STATUSES, type Category, type User } from '../../api/types';
import { Icon } from '../../components/Icon';
import { SEARCH_MAX, sortLabels, statusLabels, type TaskFilters } from '../../lib/tasks';

interface Props {
  filters: TaskFilters;
  categories: Category[];
  /** Only for admins: regular users only ever see their own and assigned tasks. */
  users: User[] | null;
  onChange: (next: Partial<TaskFilters>) => void;
}

const SEARCH_DELAY_MS = 300;

function numberOrUndefined(value: string): number | undefined {
  return value ? Number(value) : undefined;
}

export function TaskToolbar({ filters, categories, users, onChange }: Props) {
  const [search, setSearch] = useState(filters.search);

  // Typing updates the address bar (and the API request) once the user pauses.
  useEffect(() => {
    if (search === filters.search) return;
    const timer = window.setTimeout(() => onChange({ search }), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [search, filters.search, onChange]);

  // Back/forward or "Clear filters" can change the search from outside.
  const [lastOutside, setLastOutside] = useState(filters.search);
  if (filters.search !== lastOutside) {
    setLastOutside(filters.search);
    setSearch(filters.search);
  }

  return (
    <div className="task-toolbar" role="search" aria-label="Filter tasks">
      <label className="input-wrap task-search">
        <span className="sr-only">Search tasks</span>
        <Icon name="search" />
        <input
          className="input has-icon"
          type="search"
          placeholder="Search title or description"
          maxLength={SEARCH_MAX}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>

      <label className="sr-only" htmlFor="filter-status">
        Status
      </label>
      <select
        id="filter-status"
        className="input select"
        value={filters.status ?? ''}
        onChange={(e) => onChange({ status: (e.target.value || undefined) as TaskFilters['status'] })}
      >
        <option value="">All statuses</option>
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {statusLabels[s]}
          </option>
        ))}
      </select>

      <label className="sr-only" htmlFor="filter-priority">
        Priority
      </label>
      <select
        id="filter-priority"
        className="input select"
        value={filters.priority ?? ''}
        onChange={(e) => onChange({ priority: (e.target.value || undefined) as TaskFilters['priority'] })}
      >
        <option value="">All priorities</option>
        {TASK_PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>

      <label className="sr-only" htmlFor="filter-category">
        Category
      </label>
      <select
        id="filter-category"
        className="input select"
        value={filters.categoryId ?? ''}
        onChange={(e) => onChange({ categoryId: numberOrUndefined(e.target.value) })}
      >
        <option value="">All categories</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>

      {users ? (
        <>
          <label className="sr-only" htmlFor="filter-assignee">
            Assignee
          </label>
          <select
            id="filter-assignee"
            className="input select"
            value={filters.assignedToUserId ?? ''}
            onChange={(e) => onChange({ assignedToUserId: numberOrUndefined(e.target.value) })}
          >
            <option value="">Anyone</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
        </>
      ) : null}

      <label className="sr-only" htmlFor="filter-sort">
        Sort by
      </label>
      <select
        id="filter-sort"
        className="input select"
        value={filters.sortBy}
        onChange={(e) => onChange({ sortBy: e.target.value as TaskFilters['sortBy'] })}
      >
        {TASK_SORT_FIELDS.map((f) => (
          <option key={f} value={f}>
            Sort: {sortLabels[f]}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn"
        aria-label={filters.sortDirection === 'Asc' ? 'Sorted ascending' : 'Sorted descending'}
        title="Change sort direction"
        onClick={() => onChange({ sortDirection: filters.sortDirection === 'Asc' ? 'Desc' : 'Asc' })}
      >
        {filters.sortDirection === 'Asc' ? '↑' : '↓'}
      </button>

      <button
        type="button"
        className="btn"
        aria-pressed={filters.overdue}
        onClick={() => onChange({ overdue: !filters.overdue })}
      >
        Overdue only
      </button>
    </div>
  );
}
