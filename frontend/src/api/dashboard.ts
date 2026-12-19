import { apiRequest } from './client';
import type { AdminOverview, DashboardStats, MyOverview } from './types';

export const dashboardApi = {
  stats: (signal?: AbortSignal) => apiRequest<DashboardStats>('/api/dashboard/stats', { signal }),
  /** Admin only: the API answers 403 for anyone else. */
  admin: (signal?: AbortSignal) => apiRequest<AdminOverview>('/api/dashboard/admin', { signal }),
  me: (signal?: AbortSignal) => apiRequest<MyOverview>('/api/dashboard/me', { signal }),
};
