import { apiRequest } from './client';
import type { Category } from './types';

export interface SaveCategoryRequest {
  name: string;
  description: string | null;
}

const categoryPath = (id: number) => `/api/categories/${encodeURIComponent(String(id))}`;

export const categoriesApi = {
  list: (signal?: AbortSignal) => apiRequest<Category[]>('/api/categories', { signal }),
  /** The three below are admin only. */
  create: (request: SaveCategoryRequest) =>
    apiRequest<Category>('/api/categories', { method: 'POST', body: request }),
  update: (id: number, request: SaveCategoryRequest) =>
    apiRequest<Category>(categoryPath(id), { method: 'PUT', body: request }),
  remove: (id: number) => apiRequest<undefined>(categoryPath(id), { method: 'DELETE' }),
};
