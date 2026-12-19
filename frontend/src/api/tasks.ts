import { apiDownload, apiRequest } from './client';
import type {
  Activity,
  CreateTaskRequest,
  PagedResult,
  Task,
  TaskQuery,
  TaskStatus,
  UpdateTaskRequest,
} from './types';

/** Builds the query string for GET /api/tasks, leaving out filters that are not set. */
export function taskQueryString(query: TaskQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

const taskPath = (id: number) => `/api/tasks/${encodeURIComponent(String(id))}`;

export const tasksApi = {
  list: (query: TaskQuery, signal?: AbortSignal) =>
    apiRequest<PagedResult<Task>>(`/api/tasks${taskQueryString(query)}`, { signal }),
  get: (id: number, signal?: AbortSignal) => apiRequest<Task>(taskPath(id), { signal }),
  activity: (id: number, signal?: AbortSignal) =>
    apiRequest<Activity[]>(`${taskPath(id)}/activity`, { signal }),
  create: (request: CreateTaskRequest) => apiRequest<Task>('/api/tasks', { method: 'POST', body: request }),
  update: (id: number, request: UpdateTaskRequest) =>
    apiRequest<Task>(taskPath(id), { method: 'PUT', body: request }),
  changeStatus: (id: number, status: TaskStatus) =>
    apiRequest<Task>(`${taskPath(id)}/status`, { method: 'PATCH', body: { status } }),
  remove: (id: number) => apiRequest<undefined>(taskPath(id), { method: 'DELETE' }),
  /** CSV of every visible task matching the filters (paging is ignored by the API). */
  exportCsv: (query: TaskQuery) =>
    apiDownload(
      `/api/tasks/export${taskQueryString({ ...query, page: undefined, pageSize: undefined })}`,
      'tasks.csv',
    ),
};
