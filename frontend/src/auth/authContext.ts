import { createContext } from 'react';
import type { AuthResponse, LoginRequest, RegisterRequest, User } from '../api/types';

export type SignOutReason = 'manual' | 'expired';

export interface AuthContextValue {
  user: User | null;
  isAdmin: boolean;
  /** Why the last session ended, shown once on the sign-in page. */
  notice: SignOutReason | null;
  signIn: (request: LoginRequest) => Promise<User>;
  signUp: (request: RegisterRequest) => Promise<User>;
  signOut: (reason?: SignOutReason) => void;
  /** After the profile changes on the server: show the new name everywhere. */
  updateUser: (user: User) => void;
  /**
   * Runs a request that revokes the current token and returns a new one (a password change), then
   * switches to the new token. Does nothing with the answer if the user signed out while it was pending.
   */
  rotateSession: (request: () => Promise<AuthResponse>) => Promise<void>;
  clearNotice: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
