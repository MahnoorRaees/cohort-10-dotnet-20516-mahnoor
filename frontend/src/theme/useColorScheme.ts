import { useSyncExternalStore } from 'react';

const DARK = '(prefers-color-scheme: dark)';

function subscribe(onChange: () => void) {
  const system = window.matchMedia?.(DARK);
  const choice = new MutationObserver(onChange);
  choice.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  system?.addEventListener('change', onChange);
  return () => {
    choice.disconnect();
    system?.removeEventListener('change', onChange);
  };
}

function current(): 'light' | 'dark' {
  const choice = document.documentElement.dataset.theme;
  if (choice === 'light' || choice === 'dark') return choice;
  return window.matchMedia?.(DARK).matches ? 'dark' : 'light';
}

/** The colours on screen right now, for pictures: everything in CSS follows light-dark() on its own. */
export function useColorScheme(): 'light' | 'dark' {
  return useSyncExternalStore(subscribe, current);
}
