/** Client-side checks that mirror the API's validation attributes, so mistakes show before a round trip. */

/**
 * Like the API's [EmailAddress] check: exactly one "@" with text on both sides, and no spaces.
 * A dot is not required, so addresses such as sara@intranet that the API accepts can sign in here
 * too. Checked by hand instead of with a regex, so a long hostile input cannot make it backtrack.
 */
function looksLikeEmail(value: string): boolean {
  if (/\s/.test(value)) return false;
  const at = value.indexOf('@');
  return at > 0 && at === value.lastIndexOf('@') && at < value.length - 1;
}

export interface PasswordRules {
  length: boolean;
  mixedCase: boolean;
  digit: boolean;
}

export function checkPassword(password: string): PasswordRules {
  return {
    length: password.length >= 8 && password.length <= 64,
    mixedCase: /[a-z]/.test(password) && /[A-Z]/.test(password),
    // Any Unicode decimal digit, like \d in the API's .NET regular expression. .NET reads text as
    // UTF-16 units, so digits outside the Basic Multilingual Plane (two units) do not count there.
    digit: [...password].some((ch) => ch.length === 1 && /\p{Nd}/u.test(ch)),
  };
}

export function validateEmail(email: string): string | undefined {
  const value = email.trim();
  if (!value) return 'Enter your email address.';
  if (value.length > 256 || !looksLikeEmail(value)) return 'Enter a valid email address.';
  return undefined;
}

export function validateFullName(name: string): string | undefined {
  const length = name.trim().length;
  if (length === 0) return 'Enter your full name.';
  if (length < 2 || length > 100) return 'Full name must be 2 to 100 characters.';
  return undefined;
}

export function validateNewPassword(password: string): string | undefined {
  if (!password) return 'Create a password.';
  const rules = checkPassword(password);
  if (!rules.length) return 'Password must be 8 to 64 characters.';
  if (!rules.mixedCase || !rules.digit)
    return 'Password must contain an uppercase letter, a lowercase letter and a digit.';
  return undefined;
}

export function validateSignInPassword(password: string): string | undefined {
  if (!password) return 'Enter your password.';
  if (password.length > 128) return 'Password is too long.';
  return undefined;
}
