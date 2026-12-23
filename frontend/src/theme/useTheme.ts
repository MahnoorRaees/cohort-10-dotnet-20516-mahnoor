import { useCallback, useState } from 'react';
import { applyTheme, nextTheme, readTheme, type ThemeChoice } from './theme';

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeChoice>(readTheme);
  const setTheme = useCallback((choice: ThemeChoice) => {
    applyTheme(choice);
    setThemeState(choice);
  }, []);
  // Steps from the theme this tab shows, even if another tab saved a different one meanwhile.
  const cycleTheme = useCallback(() => setTheme(nextTheme(theme)), [setTheme, theme]);
  return { theme, setTheme, cycleTheme };
}
