import { describe, expect, it } from 'vitest';
import {
  checkPassword,
  validateEmail,
  validateFullName,
  validateNewPassword,
  validateSignInPassword,
} from './validation';

describe('validation', () => {
  it('checks email addresses', () => {
    expect(validateEmail('')).toBe('Enter your email address.');
    expect(validateEmail('not-an-email')).toBe('Enter a valid email address.');
    expect(validateEmail(`${'a'.repeat(251)}@x.com`)).toBe('Enter a valid email address.');
    expect(validateEmail('  sara@example.com ')).toBeUndefined();
    // The API accepts an address without a dot in the domain, so sign-in must too.
    expect(validateEmail('sara@intranet')).toBeUndefined();
    expect(validateEmail('sara ali@example.com')).toBeUndefined();
    expect(validateEmail('a@b@c.com')).toBe('Enter a valid email address.');
    expect(validateEmail('@example.com')).toBe('Enter a valid email address.');
    expect(validateEmail('sara@')).toBe('Enter a valid email address.');
  });

  it('counts any Unicode digit as a number, like the API', () => {
    expect(checkPassword('Abcdefg١').digit).toBe(true);
    expect(validateNewPassword('Abcdefg١')).toBeUndefined();
    // A digit outside the Basic Multilingual Plane is two UTF-16 units, which .NET's \d rejects.
    expect(checkPassword('Abcdefg𝟏').digit).toBe(false);
  });

  it('checks full names like the API (2 to 100 characters)', () => {
    expect(validateFullName('  ')).toBe('Enter your full name.');
    expect(validateFullName('A')).toBe('Full name must be 2 to 100 characters.');
    expect(validateFullName('x'.repeat(101))).toBe('Full name must be 2 to 100 characters.');
    expect(validateFullName('Sara Ali')).toBeUndefined();
  });

  it('applies the API password rules to new passwords', () => {
    expect(validateNewPassword('')).toBe('Create a password.');
    expect(validateNewPassword('Ab1')).toBe('Password must be 8 to 64 characters.');
    expect(validateNewPassword(`Ab1${'x'.repeat(62)}`)).toBe('Password must be 8 to 64 characters.');
    expect(validateNewPassword('alllowercase1')).toMatch(/uppercase/);
    expect(validateNewPassword('NoDigitsHere')).toMatch(/digit/);
    expect(validateNewPassword('Demo1234')).toBeUndefined();
  });

  it('reports each password rule separately', () => {
    expect(checkPassword('abc')).toEqual({ length: false, mixedCase: false, digit: false });
    expect(checkPassword('abcDEFGH1')).toEqual({ length: true, mixedCase: true, digit: true });
  });

  it('only asks for a sign-in password and caps its length', () => {
    expect(validateSignInPassword('')).toBe('Enter your password.');
    expect(validateSignInPassword('x'.repeat(129))).toBe('Password is too long.');
    expect(validateSignInPassword('anything')).toBeUndefined();
  });
});
