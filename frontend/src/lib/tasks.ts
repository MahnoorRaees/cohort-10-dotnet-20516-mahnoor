import {
  TASK_PRIORITIES,
  TASK_SORT_FIELDS,
  TASK_STATUSES,
  type SortDirection,
  type TaskPriority,
  type TaskQuery,
  type TaskSortField,
  type TaskStatus,
} from '../api/types';

export const statusLabels: Record<TaskStatus, string> = {
  Pending: 'Pending',
  InProgress: 'In progress',
  Completed: 'Completed',
};

export const sortLabels: Record<TaskSortField, string> = {
  CreatedAt: 'Newest',
  DueDate: 'Due date',
  Priority: 'Priority',
  Title: 'Title',
  Status: 'Status',
};

export const TITLE_MIN = 3;
export const TITLE_MAX = 200;
export const DESCRIPTION_MAX = 2000;
export const SEARCH_MAX = 100;
export const PAGE_SIZE = 10;
/** The API caps a page at 100 tasks; the board shows up to this many per column. */
export const BOARD_PAGE_SIZE = 100;

function isOneOf<T extends string>(values: readonly T[], value: string | null): value is T {
  return value !== null && (values as readonly string[]).includes(value);
}

function positiveInt(value: string | null): number | undefined {
  if (!value || !/^\d{1,9}$/.test(value)) return undefined;
  const number = Number(value);
  return number >= 1 ? number : undefined;
}

export type TaskView = 'board' | 'list';

export interface TaskFilters {
  view: TaskView;
  search: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  categoryId?: number;
  assignedToUserId?: number;
  overdue: boolean;
  sortBy: TaskSortField;
  sortDirection: SortDirection;
  page: number;
}

/** Reads the filters from the address bar. Anything unknown or malformed is ignored, never sent on. */
export function readFilters(params: URLSearchParams): TaskFilters {
  const status = params.get('status');
  const priority = params.get('priority');
  const sortBy = params.get('sort');
  return {
    view: params.get('view') === 'list' ? 'list' : 'board',
    search: (params.get('q') ?? '').slice(0, SEARCH_MAX),
    status: isOneOf(TASK_STATUSES, status) ? status : undefined,
    priority: isOneOf(TASK_PRIORITIES, priority) ? priority : undefined,
    categoryId: positiveInt(params.get('category')),
    assignedToUserId: positiveInt(params.get('assignee')),
    overdue: params.get('overdue') === 'true',
    sortBy: isOneOf(TASK_SORT_FIELDS, sortBy) ? sortBy : 'CreatedAt',
    sortDirection: params.get('dir') === 'asc' ? 'Asc' : 'Desc',
    page: Math.min(positiveInt(params.get('page')) ?? 1, 10_000),
  };
}

/** The reverse of readFilters: only values that differ from the defaults go in the address bar. */
export function writeFilters(filters: TaskFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.view === 'list') params.set('view', 'list');
  // Kept as typed, so a pause after a space does not eat the space; toQuery trims it.
  if (filters.search.trim()) params.set('q', filters.search);
  if (filters.status) params.set('status', filters.status);
  if (filters.priority) params.set('priority', filters.priority);
  if (filters.categoryId) params.set('category', String(filters.categoryId));
  if (filters.assignedToUserId) params.set('assignee', String(filters.assignedToUserId));
  if (filters.overdue) params.set('overdue', 'true');
  if (filters.sortBy !== 'CreatedAt') params.set('sort', filters.sortBy);
  if (filters.sortDirection === 'Asc') params.set('dir', 'asc');
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
}

/** The API query for the filters. The board asks per column, so it passes the column's status. */
export function toQuery(filters: TaskFilters, isAdmin: boolean, status?: TaskStatus): TaskQuery {
  const board = filters.view === 'board';
  return {
    search: filters.search.trim() || undefined,
    status: board ? status : filters.status,
    priority: filters.priority,
    categoryId: filters.categoryId,
    // The API ignores this for regular users; leave it out so the request says what it means.
    assignedToUserId: isAdmin ? filters.assignedToUserId : undefined,
    overdue: filters.overdue || undefined,
    sortBy: filters.sortBy,
    sortDirection: filters.sortDirection,
    page: board ? 1 : filters.page,
    pageSize: board ? BOARD_PAGE_SIZE : PAGE_SIZE,
  };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The first due date the API accepts. It compares with today's date in UTC, so the later of the
 * local and UTC dates is used: then the form never offers a day the server would reject.
 */
export function earliestDueDate(now: Date = new Date()): string {
  const local = isoDate(now);
  const utc = now.toISOString().slice(0, 10);
  return local > utc ? local : utc;
}

/** The API sends due dates as midnight with no zone; keep the calendar date as it is. */
export function dueDateValue(dueDate: string | null): string {
  return dueDate ? dueDate.slice(0, 10) : '';
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDueDate(dueDate: string | null): string {
  const value = dueDateValue(dueDate);
  if (!value) return 'No due date';
  const [year, month, day] = value.split('-').map(Number);
  return dateFormat.format(new Date(year ?? 0, (month ?? 1) - 1, day ?? 1));
}

/** Timestamps from the API are UTC; show them in the reader's own time zone. */
export function formatDateTime(value: string): string {
  const withZone = /(?:[zZ]|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`;
  const date = new Date(withZone);
  return Number.isNaN(date.getTime()) ? '' : dateTimeFormat.format(date);
}
