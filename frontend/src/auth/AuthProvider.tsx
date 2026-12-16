import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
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

  const signOut = useCallback(
    (reason: SignOutReason = 'manual') => {
      clearSession();
      queryClient.clear();
      setSession(null);
      setNotice(reason);
    },
    [queryClient],
  );

  // The API client raises this when the server rejects the token (expired, password changed, user removed).
  useEffect(() => {
    const handler = () => signOut('expired');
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

  const signIn = useCallback(async (request: LoginRequest) => {
    const next = saveSession(await authApi.login(request));
    setNotice(null);
    setSession(next);
    return next.user;
  }, []);

  const signUp = useCallback(async (request: RegisterRequest) => {
    const next = saveSession(await authApi.register(request));
    setNotice(null);
    setSession(next);
    return next.user;
  }, []);

  const updateUser = useCallback((user: User) => {
    updateSessionUser(user);
    setSession((current) => (current ? { ...current, user } : current));
  }, []);

  const replaceSession = useCallback((response: AuthResponse) => {
    setSession(saveSession(response));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      isAdmin: session?.user.role === 'Admin',
      notice,
      signIn,
      signUp,
      signOut,
      updateUser,
      replaceSession,
      clearNotice: () => setNotice(null),
    }),
    [session, notice, signIn, signUp, signOut, updateUser, replaceSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
