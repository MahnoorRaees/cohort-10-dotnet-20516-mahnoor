import type { AuthResponse, User } from '../api/types';

const KEY = 'taskora.session';

export interface Session {
  token: string;
  expiresAt: number;
  user: User;
}

/**
 * The session lives in sessionStorage: it survives a page refresh but ends when the tab closes,
 * and it is never shared with other tabs or sent to the server as a cookie.
 */
/*
 * Storage can throw (blocked by browser settings, full quota). Every access goes through these
 * helpers, so a storage failure never stops the app from starting or a user from signing out.
 * Once storage has failed, the session is also kept in memory, so the API client can still send
 * the token; it then lasts until the page is reloaded.
 */
let storageFailed = false;
let inMemory: string | null = null;

function readStored(): string | null {
  if (storageFailed) return inMemory;
  try {
    // Remember what was read, so the session survives if storage fails later in this page.
    inMemory = sessionStorage.getItem(KEY);
    return inMemory;
  } catch {
    storageFailed = true;
    return inMemory;
  }
}

function writeStored(value: string): void {
  inMemory = value;
  try {
    sessionStorage.setItem(KEY, value);
  } catch {
    storageFailed = true;
  }
}

function removeStored(): void {
  inMemory = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    storageFailed = true;
  }
}

export function saveSession(response: AuthResponse): Session {
  const session: Session = {
    token: response.token,
    expiresAt: Date.parse(response.expiresAtUtc),
    user: response.user,
  };
  writeStored(JSON.stringify(session));
  return session;
}

export function updateSessionUser(user: User): void {
  const session = loadSession();
  if (session) writeStored(JSON.stringify({ ...session, user }));
}

function isSession(value: unknown): value is Session {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const user = v.user as Record<string, unknown> | undefined;
  return (
    typeof v.token === 'string' &&
    v.token.length > 0 &&
    typeof v.expiresAt === 'number' &&
    typeof user === 'object' &&
    user !== null &&
    typeof user.id === 'number' &&
    typeof user.fullName === 'string' &&
    (user.role === 'Admin' || user.role === 'User')
  );
}

/** Returns the stored session, or null when there is none, it is malformed or it has expired. */
export function loadSession(now: number = Date.now()): Session | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readStored() ?? 'null');
  } catch {
    parsed = null;
  }
  if (!isSession(parsed) || parsed.expiresAt <= now) {
    removeStored();
    return null;
  }
  return parsed;
}

export function clearSession(): void {
  removeStored();
}
