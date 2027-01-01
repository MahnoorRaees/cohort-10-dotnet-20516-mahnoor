import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth';
import { UNAUTHORIZED_EVENT } from '../api/client';
import type { AuthResponse, LoginRequest, RegisterRequest, User } from '../api/types';
import { AuthContext, type AuthContextValue, type SignOutReason } from './authContext';
import { clearSession, loadSession, saveSession, updateSessionUser, type Session } from './session';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [notice, setNotice] = useState<SignOutReason | null>(null);
  // Counts sign-in attempts and sign-outs, so only the latest one can set the session.
  const attempt = useRef(0);

  const signOut = useCallback(
    (reason: SignOutReason = 'manual') => {
      attempt.current += 1;
      clearSession();
      queryClient.clear();
      setSession(null);
      setNotice(reason);
    },
    [queryClient],
  );

  // The API client raises this when the server rejects the token (expired, password changed, user removed).
  // It names the rejected token: a 401 for a token that is no longer the current one is ignored.
  const currentToken = useRef(session?.token ?? null);
  // While a password change is pending the server may already reject the old token, before the answer
  // with the new one arrives. That rejection is remembered here and only counts if the change fails.
  // It belongs to the session that started the change: after a sign-out it must not protect the next one.
  const rotation = useRef<{ attempt: number; rejected: boolean } | null>(null);
  useEffect(() => {
    currentToken.current = session?.token ?? null;
  }, [session]);
  useEffect(() => {
    const handler = (event: Event) => {
      // A request sent with no token names null, so it cannot end a session that has one.
      const rejected = event instanceof CustomEvent ? (event.detail as string | null) : currentToken.current;
      if (rejected !== currentToken.current) return;
      if (rotation.current?.attempt === attempt.current) rotation.current.rejected = true;
      else signOut('expired');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handler);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handler);
  }, [signOut]);

  // Sign out on the dot when the token expires, even if the page is left open.
  useEffect(() => {
    if (!session) return;
    const remaining = session.expiresAt - Date.now();
    const timer = window.setTimeout(() => signOut('expired'), Math.max(0, Math.min(remaining, 2 ** 31 - 1)));
    return () => window.clearTimeout(timer);
  }, [session, signOut]);

  // A stored session may be stale (password changed, user removed): confirm it with the server once.
  const sessionToken = session?.token;
  useEffect(() => {
    if (!sessionToken) return;
    const controller = new AbortController();
    authApi
      .me(controller.signal)
      .then((user) => {
        updateSessionUser(user);
        setSession((current) => (current ? { ...current, user } : current));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [sessionToken]);

  /**
   * Saves the session from a sign-in or sign-up, unless a newer attempt or a sign-out happened while
   * it was pending. Cached data from any earlier account is dropped, so nothing shows under the
   * wrong user.
   */
  const startSession = useCallback(
    async (request: () => Promise<AuthResponse>) => {
      const id = ++attempt.current;
      const response = await request();
      if (id !== attempt.current) throw new Error('A newer sign-in replaced this one.');
      queryClient.clear();
      const next = saveSession(response);
      setNotice(null);
      setSession(next);
      return next.user;
    },
    [queryClient],
  );

  const signIn = useCallback(
    (request: LoginRequest) => startSession(() => authApi.login(request)),
    [startSession],
  );

  const signUp = useCallback(
    (request: RegisterRequest) => startSession(() => authApi.register(request)),
    [startSession],
  );

  const updateUser = useCallback((user: User) => {
    updateSessionUser(user);
    setSession((current) => (current ? { ...current, user } : current));
  }, []);

  const rotateSession = useCallback(
    async (request: () => Promise<AuthResponse>) => {
      const id = attempt.current;
      const current = { attempt: id, rejected: false };
      rotation.current = current;
      try {
        const response = await request();
        // A sign-out (or another sign-in) while the request was pending wins over its answer.
        if (id !== attempt.current) throw new Error('The session ended before the change finished.');
        const next = saveSession(response);
        currentToken.current = next.token;
        setSession(next);
      } catch (error) {
        if (current.rejected && id === attempt.current) signOut('expired');
        throw error;
      } finally {
        if (rotation.current === current) rotation.current = null;
      }
    },
    [signOut],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      isAdmin: session?.user.role === 'Admin',
      notice,
      signIn,
      signUp,
      signOut,
      updateUser,
      rotateSession,
      clearNotice: () => setNotice(null),
    }),
    [session, notice, signIn, signUp, signOut, updateUser, rotateSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
