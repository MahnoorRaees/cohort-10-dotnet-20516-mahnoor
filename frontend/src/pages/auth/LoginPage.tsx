import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/useAuth';
import { Brand } from '../../components/Brand';
import { Icon } from '../../components/Icon';
import { PasswordField } from '../../components/PasswordField';
import { TextField } from '../../components/TextField';
import {
  checkPassword,
  validateEmail,
  validateFullName,
  validateNewPassword,
  validateSignInPassword,
} from '../../lib/validation';
import { Showcase } from './Showcase';
import './auth.css';

type Mode = 'signin' | 'signup';
type Errors = Partial<Record<'fullName' | 'email' | 'password', string>>;

function firstFieldErrors(error: ApiError): Errors {
  const pick = (key: string) => error.fieldErrors[key]?.[0];
  return { fullName: pick('fullName'), email: pick('email'), password: pick('password') };
}

export function LoginPage() {
  const { signIn, signUp, notice, clearNotice } = useAuth();

  const [mode, setMode] = useState<Mode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const waitSeconds = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  // Counts down after the server says "too many attempts".
  useEffect(() => {
    if (waitUntil <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= waitUntil) {
        window.clearInterval(timer);
        setFormError('');
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [waitUntil]);

  const switchMode = (next: Mode) => {
    // A pending request belongs to the current form; switching now would mix up its result.
    if (busy) return;
    setMode(next);
    setErrors({});
    setFormError('');
    setPassword('');
  };

  const validate = (): Errors =>
    mode === 'signin'
      ? { email: validateEmail(email), password: validateSignInPassword(password) }
      : {
          fullName: validateFullName(fullName),
          email: validateEmail(email),
          password: validateNewPassword(password),
        };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || waitSeconds > 0) return;
    clearNotice();
    setFormError('');
    const found = validate();
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;

    setBusy(true);
    try {
      const request = { email: email.trim(), password };
      if (mode === 'signin') await signIn(request);
      else await signUp({ ...request, fullName: fullName.trim() });
      // Once signed in, RedirectIfSignedIn sends the user back to the page they asked for.
    } catch (error) {
      setPassword('');
      if (error instanceof ApiError) {
        if (error.status === 429) {
          const seconds = error.retryAfterSeconds ?? 60;
          setWaitUntil(Date.now() + seconds * 1000);
          setNow(Date.now());
        }
        setErrors(firstFieldErrors(error));
        setFormError(error.status === 401 ? 'Invalid email or password.' : error.message);
      } else {
        setFormError('Something went wrong. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const rules = checkPassword(password);
  const submitLabel =
    waitSeconds > 0
      ? `Try again in ${waitSeconds}s`
      : busy
        ? mode === 'signin'
          ? 'Signing in…'
          : 'Creating account…'
        : mode === 'signin'
          ? 'Sign in'
          : 'Create account';

  return (
    <main className="auth">
      <div className="auth-form">
        <Brand />
        <div className="auth-box rise">
          <div className="seg" role="tablist" aria-label="Sign in or create an account">
            <button
              type="button"
              role="tab"
              id="auth-tab-signin"
              aria-controls="auth-panel"
              aria-selected={mode === 'signin'}
              disabled={busy}
              onClick={() => switchMode('signin')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              id="auth-tab-signup"
              aria-controls="auth-panel"
              aria-selected={mode === 'signup'}
              disabled={busy}
              onClick={() => switchMode('signup')}
            >
              Create account
            </button>
          </div>

          <div
            id="auth-panel"
            role="tabpanel"
            aria-labelledby={mode === 'signin' ? 'auth-tab-signin' : 'auth-tab-signup'}
          >
            <form className="auth-fields" onSubmit={onSubmit} noValidate>
              <div className="auth-head">
                <h1>{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h1>
                <p>
                  {mode === 'signin'
                    ? 'Sign in to pick up where you left off.'
                    : 'Free to join. New accounts get the User role.'}
                </p>
              </div>

              {notice === 'expired' ? (
                <p className="notice">Your session has ended. Please sign in again.</p>
              ) : null}
              {notice === 'manual' ? <p className="notice">You have signed out.</p> : null}

              {mode === 'signup' ? (
                <TextField
                  label="Full name"
                  icon="user"
                  autoComplete="name"
                  placeholder="Your full name"
                  maxLength={100}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  error={errors.fullName}
                />
              ) : null}
              <TextField
                label="Email"
                icon="mail"
                type="email"
                autoComplete={mode === 'signin' ? 'username' : 'email'}
                placeholder="you@company.com"
                maxLength={256}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={errors.email}
              />
              <PasswordField
                label="Password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                placeholder={mode === 'signin' ? 'Your password' : 'Create a password'}
                maxLength={mode === 'signin' ? 128 : 64}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={errors.password}
                hint={
                  mode === 'signup' ? (
                    <span className="rules">
                      <span className={rules.length ? 'ok' : undefined}>8 to 64 characters</span>
                      <span className={rules.mixedCase ? 'ok' : undefined}>Upper and lower case</span>
                      <span className={rules.digit ? 'ok' : undefined}>A number</span>
                    </span>
                  ) : undefined
                }
              />

              {formError ? (
                <p className="form-error" role="alert">
                  {formError}
                </p>
              ) : null}

              <button
                className="btn btn-primary auth-submit"
                type="submit"
                disabled={busy || waitSeconds > 0}
              >
                {submitLabel}
                {!busy && waitSeconds === 0 ? <Icon name="arrow" /> : null}
              </button>
            </form>
          </div>
        </div>
        <p className="auth-foot muted">Your session ends when you close this tab.</p>
      </div>
      <Showcase />
    </main>
  );
}
