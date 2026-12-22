import { describe, expect, it, vi } from 'vitest';
import { authResponse, json, problem, sara } from '../test/utils';
import { saveSession } from '../auth/session';
import { ApiError, UNAUTHORIZED_EVENT, apiRequest } from './client';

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
