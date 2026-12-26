/** Shapes returned by the Task Management API. Kept in step with backend/src/TaskManagement.Api/DTOs. */

export type Role = 'Admin' | 'User';

export interface User {
  id: number;
  fullName: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  expiresAtUtc: string;
  user: User;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
}

export interface CategoryCount {
  categoryId: number | null;
  name: string;
  count: number;
}

export interface DashboardStats {
  scope: string;
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
  overdue: number;
  dueToday: number;
  dueThisWeek: number;
  completionRate: number;
  byPriority: Record<string, number>;
  byCategory: CategoryCount[];
}

export interface RecentActivity {
  id: number;
  taskId: number;
  taskTitle: string;
  action: string;
  details: string;
  user: UserSummary | null;
  createdAt: string;
}

export interface WorkloadEntry {
  userId: number;
  fullName: string;
  open: number;
  inProgress: number;
  overdue: number;
  completedLast7Days: number;
}

/** GET /api/dashboard/admin (Admin only). */
export interface AdminOverview {
  users: { total: number; admins: number; users: number; newLast7Days: number };
  unassignedOpen: number;
  workload: WorkloadEntry[];
  recentActivity: RecentActivity[];
}

export interface UpNextTask {
  id: number;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  isOverdue: boolean;
}

/** GET /api/dashboard/me: the signed-in user's own work. */
export interface MyOverview {
  assignedToMeOpen: number;
  createdByMeOpen: number;
  completedLast7Days: number;
  upNext: UpNextTask[];
  recentActivity: RecentActivity[];
}

/** RFC 9457 problem details, as the API sends for every error. */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  errors?: Record<string, string[]>;
}

export const TASK_STATUSES = ['Pending', 'InProgress', 'Completed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_SORT_FIELDS = ['CreatedAt', 'DueDate', 'Priority', 'Title', 'Status'] as const;
export type TaskSortField = (typeof TASK_SORT_FIELDS)[number];
export type SortDirection = 'Asc' | 'Desc';

export interface UserSummary {
  id: number;
  fullName: string;
  email: string;
}

export interface CategorySummary {
  id: number;
  name: string;
}

/** What the signed-in user may do with a task, decided by the API. */
export interface TaskPermissions {
  canEdit: boolean;
  canChangeStatus: boolean;
  canDelete: boolean;
}

export interface Task {
  id: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  /** Date only; the API sends midnight with no time zone. */
  dueDate: string | null;
  isOverdue: boolean;
  category: CategorySummary | null;
  assignedTo: UserSummary | null;
  createdBy: UserSummary | null;
  createdAt: string;
  updatedAt: string | null;
  completedAt: string | null;
  permissions: TaskPermissions;
  /** Raised by the API on every change; sent back on update so a save never overwrites a newer change. */
  revision: number;
}

export interface Activity {
  id: number;
  action: string;
  details: string;
  user: UserSummary | null;
  createdAt: string;
}

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface TaskQuery {
  search?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  categoryId?: number;
  assignedToUserId?: number;
  overdue?: boolean;
  sortBy?: TaskSortField;
  sortDirection?: SortDirection;
  page?: number;
  pageSize?: number;
}

export interface CreateTaskRequest {
  title: string;
  description: string | null;
  priority: TaskPriority;
  /** yyyy-MM-dd, or null for no due date. */
  dueDate: string | null;
  categoryId: number | null;
  assignedToUserId: number | null;
}

export interface UpdateTaskRequest extends CreateTaskRequest {
  status: TaskStatus;
  /** The task's revision when the form was opened; the API answers 409 if it has changed since. */
  expectedRevision: number;
}

export interface Category {
  id: number;
  name: string;
  description: string | null;
}
