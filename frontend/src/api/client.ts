import { loadSession } from '../auth/session';
import type { ProblemDetails } from './types';

/** The API's origin without trailing slashes, so paths can be joined with a single "/". */
function trimTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

const baseUrl = trimTrailingSlashes(import.meta.env.VITE_API_URL ?? '');

/** The full URL of an API path such as "/hubs/tasks". */
export function apiUrl(path: string): string {
  return `${baseUrl}${path}`;
}

/** An error response from the API, with the server's message and field errors when it sent them. */
export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string[]>;
  readonly retryAfterSeconds: number | null;

  constructor(
    status: number,
    message: string,
    fieldErrors: Record<string, string[]> = {},
    retryAfter: number | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.retryAfterSeconds = retryAfter;
  }
}

/** Fired when the server rejects the session's token, so the app can sign out. */
export const UNAUTHORIZED_EVENT = 'taskora:unauthorized';

const fallbackMessages: Record<number, string> = {
  400: 'Some of the details are not valid.',
  401: 'Your session has ended. Please sign in again.',
  403: 'You do not have permission to do that.',
  404: 'We could not find what you were looking for.',
  409: 'That conflicts with something that already exists.',
  429: 'Too many attempts. Please wait a moment and try again.',
};

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : null;
}

/** Field names from ASP.NET validation come in PascalCase; the forms use camelCase. */
function camelKeys(errors: Record<string, string[]> | undefined): Record<string, string[]> {
  if (!errors) return {};
  return Object.fromEntries(
    Object.entries(errors).map(([key, value]) => [key.charAt(0).toLowerCase() + key.slice(1), value]),
  );
}

async function toApiError(response: Response): Promise<ApiError> {
  let problem: ProblemDetails = {};
  if (response.headers.get('content-type')?.includes('json')) {
    try {
      const decoded: unknown = await response.json();
      // A body such as `null` or `"text"` is valid JSON but not a problem object.
      problem = typeof decoded === 'object' && decoded !== null ? (decoded as ProblemDetails) : {};
    } catch {
      problem = {};
    }
  }
  const message =
    problem.detail ||
    (response.status >= 500 ? undefined : problem.title) ||
    fallbackMessages[response.status] ||
    'Something went wrong. Please try again.';
  return new ApiError(
    response.status,
    message,
    camelKeys(problem.errors),
    parseRetryAfter(response.headers.get('Retry-After')),
  );
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  /** Sign-in and sign-up send no token, and a 401 there means wrong details, not an ended session. */
  anonymous?: boolean;
}

/** Sends a request with the session's token and turns an error response into an ApiError. */
async function send(path: string, options: RequestOptions, accept: string): Promise<Response> {
  const headers: Record<string, string> = { Accept: accept };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const token = options.anonymous ? null : (loadSession()?.token ?? null);
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }

  if (!response.ok) {
    const error = await toApiError(response);
    // The event names the rejected token, so a late 401 for an older session cannot end a newer one.
    if (response.status === 401 && !options.anonymous)
      window.dispatchEvent(new CustomEvent<string | null>(UNAUTHORIZED_EVENT, { detail: token }));
    throw error;
  }
  return response;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options, 'application/json');
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface Download {
  blob: Blob;
  fileName: string;
  /** The response's headers, for extra details such as a truncation flag. */
  headers: Headers;
}

/** The file name from Content-Disposition, reduced to safe characters; the fallback otherwise. */
export function downloadName(header: string | null, fallback: string): string {
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header ?? '');
  const raw = match?.[1] ? decodeURIComponent(match[1]) : '';
  const safe = raw.replace(/[^\w.-]+/g, '_').replace(/^[._]+/, '');
  return safe || fallback;
}

/** Downloads a file (for example a CSV export) with the session's token. */
export async function apiDownload(
  path: string,
  fallbackName: string,
  signal?: AbortSignal,
): Promise<Download> {
  const response = await send(path, { signal }, 'text/csv, application/problem+json');
  return {
    blob: await response.blob(),
    fileName: downloadName(response.headers.get('Content-Disposition'), fallbackName),
    headers: response.headers,
  };
}
