import { describe, expect, it, vi } from 'vitest';
import { authResponse, json, problem, sara } from '../test/utils';
import { saveSession } from '../auth/session';
import { ApiError, UNAUTHORIZED_EVENT, apiDownload, apiRequest, downloadName } from './client';

describe('apiRequest', () => {
  it('sends JSON with the bearer token and without cookies', async () => {
    saveSession(authResponse(sara));
    const fetchMock = vi.fn(async () => json({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/api/things', { method: 'POST', body: { a: 1 } })).resolves.toEqual({
      ok: true,
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/things');
    expect(init.credentials).toBe('omit');
    expect(init.body).toBe('{"a":1}');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer token-for-2',
      'Content-Type': 'application/json',
    });
  });

  it('sends no token on anonymous requests', async () => {
    saveSession(authResponse(sara));
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal('fetch', fetchMock);
    await apiRequest('/api/auth/login', { method: 'POST', body: {}, anonymous: true });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('turns problem details into an ApiError with camelCase field errors', async () => {
    vi.stubGlobal('fetch', async () =>
      problem(400, 'Validation failed', { errors: { Email: ['Bad email'] } }),
    );
    const error = await apiRequest('/api/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      message: 'Validation failed',
      fieldErrors: { email: ['Bad email'] },
    });
  });

  it('does not show server error titles for 5xx responses', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(JSON.stringify({ title: 'NullReferenceException' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    await expect(apiRequest('/api/x')).rejects.toMatchObject({
      message: 'Something went wrong. Please try again.',
    });
  });

  it('still signs out on a 401 whose JSON body is null', async () => {
    vi.stubGlobal(
      'fetch',
      async () => new Response('null', { status: 401, headers: { 'Content-Type': 'application/json' } }),
    );
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    await expect(apiRequest('/api/x')).rejects.toMatchObject({
      status: 401,
      message: 'Your session has ended. Please sign in again.',
    });
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    expect(listener).toHaveBeenCalledOnce();
  });

  it('uses a friendly message when the body is not JSON', async () => {
    vi.stubGlobal('fetch', async () => new Response('nope', { status: 403 }));
    await expect(apiRequest('/api/x')).rejects.toMatchObject({
      status: 403,
      message: 'You do not have permission to do that.',
    });
  });

  it('reads Retry-After on 429', async () => {
    vi.stubGlobal('fetch', async () => problem(429, 'Slow down', {}, { 'Retry-After': '42' }));
    await expect(apiRequest('/api/x')).rejects.toMatchObject({ status: 429, retryAfterSeconds: 42 });
  });

  it('announces a rejected session, but not for anonymous calls', async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    vi.stubGlobal('fetch', async () => problem(401, 'No'));
    await expect(apiRequest('/api/x')).rejects.toBeInstanceOf(ApiError);
    await expect(apiRequest('/api/auth/login', { anonymous: true })).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });

  it('reports network failures plainly and passes aborts through', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(apiRequest('/api/x')).rejects.toMatchObject({
      status: 0,
      message: expect.stringMatching(/reach the server/),
    });

    vi.stubGlobal('fetch', async () => {
      throw new DOMException('aborted', 'AbortError');
    });
    await expect(apiRequest('/api/x')).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('returns nothing for 204', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }));
    await expect(apiRequest('/api/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });
});

describe('apiDownload', () => {
  it('fetches a file with the token and reads its name and headers', async () => {
    saveSession(authResponse(sara));
    const fetchMock = vi.fn(
      async () =>
        new Response('Id,Title\r\n', {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition':
              "attachment; filename=tasks-2026-12-23.csv; filename*=UTF-8''tasks-2026-12-23.csv",
            'X-Export-Truncated': 'false',
          },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const file = await apiDownload('/api/tasks/export', 'tasks.csv');

    expect(file.fileName).toBe('tasks-2026-12-23.csv');
    expect(file.headers.get('X-Export-Truncated')).toBe('false');
    expect(await file.blob.text()).toBe('Id,Title\r\n');
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-for-2' });
  });

  it('turns an error response into an ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => problem(400, 'DueFrom must be on or before DueTo.')),
    );
    await expect(apiDownload('/api/tasks/export', 'tasks.csv')).rejects.toMatchObject({
      status: 400,
      message: 'DueFrom must be on or before DueTo.',
    });
  });
});

describe('downloadName', () => {
  it('keeps only safe characters, and falls back when there is no name', () => {
    expect(downloadName('attachment; filename="report.csv"', 'x.csv')).toBe('report.csv');
    expect(downloadName("attachment; filename*=UTF-8''..%2F..%2Fetc%2Fpasswd", 'x.csv')).toBe('etc_passwd');
    expect(downloadName(null, 'x.csv')).toBe('x.csv');
    expect(downloadName('attachment; filename="..."', 'x.csv')).toBe('x.csv');
  });
});
