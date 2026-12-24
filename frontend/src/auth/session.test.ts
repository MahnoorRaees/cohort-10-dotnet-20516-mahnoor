import { afterEach, describe, expect, it, vi } from 'vitest';
import { authResponse, sara } from '../test/utils';
import { clearSession, loadSession, saveSession, updateSessionUser } from './session';

function authResponseSession() {
  const response = authResponse(sara);
  return { token: response.token, expiresAt: Date.parse(response.expiresAtUtc), user: response.user };
}

describe('session', () => {
  it('saves and loads a session', () => {
    saveSession(authResponse(sara));
    expect(loadSession()?.user.fullName).toBe('Sara Ali');
    expect(loadSession()?.token).toBe('token-for-2');
  });

  it('uses sessionStorage, not localStorage', () => {
    saveSession(authResponse(sara));
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.getItem('taskora.session')).not.toBeNull();
  });

  it('drops an expired session', () => {
    saveSession(authResponse(sara, -1));
    expect(loadSession()).toBeNull();
    expect(sessionStorage.getItem('taskora.session')).toBeNull();
  });

  it('drops malformed or tampered data', () => {
    sessionStorage.setItem('taskora.session', '{not json');
    expect(loadSession()).toBeNull();
    sessionStorage.setItem(
      'taskora.session',
      JSON.stringify({ token: 't', expiresAt: Date.now() + 60_000, user: { id: 1, role: 'SuperAdmin' } }),
    );
    expect(loadSession()).toBeNull();
  });

  it('updates the stored user and clears the session', () => {
    saveSession(authResponse(sara));
    updateSessionUser({ ...sara, fullName: 'Sara Khan' });
    expect(loadSession()?.user.fullName).toBe('Sara Khan');
    clearSession();
    expect(loadSession()).toBeNull();
    updateSessionUser(sara);
    expect(loadSession()).toBeNull();
  });

  it('drops a stored user without a name', () => {
    sessionStorage.setItem(
      'taskora.session',
      JSON.stringify({
        token: 't',
        expiresAt: Date.now() + 60_000,
        user: { id: 1, role: 'User', fullName: null },
      }),
    );
    expect(loadSession()).toBeNull();
  });

  describe('when storage is blocked', () => {
    afterEach(() => vi.restoreAllMocks());

    it('keeps a session read earlier, and still lets the user sign in and out', () => {
      sessionStorage.setItem('taskora.session', JSON.stringify(authResponseSession()));
      expect(loadSession()?.token).toBe('token-for-2');
      const blocked = () => {
        throw new DOMException('Blocked', 'SecurityError');
      };
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);

      // The session read before storage failed is still there for the API client.
      expect(loadSession()?.token).toBe('token-for-2');
      clearSession();
      expect(loadSession()).toBeNull();
      expect(saveSession(authResponse(sara)).user.fullName).toBe('Sara Ali');
      // Kept in memory, so the API client can still send the token.
      expect(loadSession()?.token).toBe('token-for-2');
      expect(() => updateSessionUser({ ...sara, fullName: 'Sara Khan' })).not.toThrow();
      expect(loadSession()?.user.fullName).toBe('Sara Khan');
      expect(() => clearSession()).not.toThrow();
      expect(loadSession()).toBeNull();
    });
  });
});
