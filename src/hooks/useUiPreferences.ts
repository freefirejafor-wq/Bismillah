import { useCallback, useEffect, useState } from 'react';
import type { ThemeAccent, UiPreferences } from '../types.ts';

const STORAGE_KEY = 'halkhata_ui_prefs_v2';

const ACCENT_THEME_COLORS: Record<ThemeAccent, string> = {
  crimson: '#b91c1c',
  emerald: '#047857',
  indigo: '#4338ca',
};

function readInitialPrefs(): UiPreferences {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UiPreferences>;
        return {
          themeAccent:
            parsed.themeAccent === 'emerald' || parsed.themeAccent === 'indigo'
              ? parsed.themeAccent
              : 'crimson',
          colorMode: parsed.colorMode === 'dark' ? 'dark' : 'light',
          hideBalances: Boolean(parsed.hideBalances),
        };
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return { themeAccent: 'crimson', colorMode: 'light', hideBalances: false };
}

export function useUiPreferences() {
  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(readInitialPrefs);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', uiPrefs.colorMode === 'dark');
    document.documentElement.setAttribute('data-accent', uiPrefs.themeAccent);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        uiPrefs.colorMode === 'dark' ? '#090d16' : ACCENT_THEME_COLORS[uiPrefs.themeAccent]
      );
    }

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(uiPrefs));
      }
    } catch {
      // Ignore storage access errors
    }
  }, [uiPrefs]);

  const setAccent = useCallback((themeAccent: ThemeAccent) => {
    setUiPrefs((prev) => ({ ...prev, themeAccent }));
  }, []);

  const toggleColorMode = useCallback(() => {
    setUiPrefs((prev) => ({
      ...prev,
      colorMode: prev.colorMode === 'dark' ? 'light' : 'dark',
    }));
  }, []);

  const toggleHideBalances = useCallback(() => {
    setUiPrefs((prev) => ({ ...prev, hideBalances: !prev.hideBalances }));
  }, []);

  return {
    uiPrefs,
    setAccent,
    toggleColorMode,
    toggleHideBalances,
  };
}
