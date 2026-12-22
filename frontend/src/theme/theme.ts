export type ThemeChoice = 'system' | 'light' | 'dark';

const KEY = 'taskora.theme';
export const themeChoices: ThemeChoice[] = ['system', 'light', 'dark'];

/** The last choice, kept in memory for when storage is blocked, so the button still works. */
let current: ThemeChoice = 'system';
let storageFailed = false;

export function readTheme(): ThemeChoice {
  if (storageFailed) return current;
  try {
    const stored = localStorage.getItem(KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    storageFailed = true;
    return current;
  }
}

/** "system" removes the override so the page follows the operating system setting. */
export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  current = choice;
  if (choice === 'system') delete root.dataset.theme;
  else root.dataset.theme = choice;
  try {
    if (choice === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // The choice still applies for this visit; it is just not remembered.
    storageFailed = true;
  }
}

export function nextTheme(choice: ThemeChoice): ThemeChoice {
  return themeChoices[(themeChoices.indexOf(choice) + 1) % themeChoices.length] ?? 'system';
}
