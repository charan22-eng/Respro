import { useEffect, useLayoutEffect, useState } from 'react';

const storageKey = 'respro.theme';
const darkScheme = '(prefers-color-scheme: dark)';

function storedTheme() {
  try {
    const value = localStorage.getItem(storageKey);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

const systemTheme = () => window.matchMedia(darkScheme).matches ? 'dark' : 'light';

export function initializeTheme() {
  document.documentElement.dataset.theme = storedTheme() || systemTheme();
}

export function useTheme() {
  const [preference, setPreference] = useState(storedTheme);
  const [system, setSystem] = useState(systemTheme);
  const theme = preference || system;

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia(darkScheme);
    const onSystemChange = ({ matches }) => setSystem(matches ? 'dark' : 'light');
    const onStorage = (event) => {
      if (event.key === storageKey || event.key === null) setPreference(storedTheme());
    };
    media.addEventListener('change', onSystemChange);
    window.addEventListener('storage', onStorage);
    return () => {
      media.removeEventListener('change', onSystemChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setPreference(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // The choice still applies for this visit when storage is unavailable.
    }
  }

  return { theme, toggleTheme };
}
