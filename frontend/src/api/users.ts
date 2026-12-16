import { apiRequest } from './client';
import type { AuthResponse, User } from './types';

const userPath = (id: number) => `/api/users/${encodeURIComponent(String(id))}`;

export const usersApi = {
  updateMe: (fullName: string) => apiRequest<User>('/api/users/me', { method: 'PUT', body: { fullName } }),
  /** Every earlier token stops working; the response carries the new one. */
  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<AuthResponse>('/api/users/me/password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    }),
  /** Admin only. The API returns at most 200 users, sorted by name. */
  list: (signal?: AbortSignal, search?: string) =>
    apiRequest<User[]>(`/api/users${search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''}`, {
      signal,
    }),
  /** Admin only: soft-deletes the user and signs them out everywhere. */
  remove: (id: number) => apiRequest<undefined>(userPath(id), { method: 'DELETE' }),
};
