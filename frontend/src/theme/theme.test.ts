import { describe, expect, it, vi } from 'vitest';
import { applyTheme, nextTheme, readTheme } from './theme';

describe('theme', () => {
  it('defaults to system and cycles system → light → dark', () => {
    expect(readTheme()).toBe('system');
    expect(nextTheme('system')).toBe('light');
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
  });

  it('stores an explicit choice and clears it for system', () => {
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(readTheme()).toBe('dark');
    applyTheme('system');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(readTheme()).toBe('system');
  });

  it('ignores unknown stored values', () => {
    localStorage.setItem('taskora.theme', 'neon');
    expect(readTheme()).toBe('system');
  });

  // Last in the file: once storage fails, the module keeps the choice in memory.
  it('keeps working when storage is blocked', () => {
    const blocked = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
    const spies = [
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked),
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked),
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked),
    ];
    expect(readTheme()).toBe('system');
    expect(() => applyTheme('dark')).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(readTheme()).toBe('dark');
    applyTheme('system');
    spies.forEach((spy) => spy.mockRestore());
  });
});
