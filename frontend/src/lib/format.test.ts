import { describe, expect, it } from 'vitest';
import { greeting, initials, plural } from './format';

describe('format', () => {
  it('pluralises', () => {
    expect(plural(1, 'task')).toBe('1 task');
    expect(plural(0, 'task')).toBe('0 tasks');
    expect(plural(3, 'task')).toBe('3 tasks');
  });

  it('greets by time of day', () => {
    expect(greeting(new Date(2026, 11, 13, 9))).toBe('Good morning');
    expect(greeting(new Date(2026, 11, 13, 14))).toBe('Good afternoon');
    expect(greeting(new Date(2026, 11, 13, 20))).toBe('Good evening');
  });

  it('makes initials from the first and last name', () => {
    expect(initials('Sara Ali')).toBe('SA');
    expect(initials('  ayesha   noor khan ')).toBe('AK');
    expect(initials('Bilal')).toBe('B');
    expect(initials('')).toBe('?');
    // A letter outside the Basic Multilingual Plane is kept whole, not cut in half.
    expect(initials('𝒜mna 𝒵ia')).toBe('𝒜𝒵');
  });
});
