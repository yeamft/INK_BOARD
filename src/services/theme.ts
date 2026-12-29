import { useSyncExternalStore } from 'react';
import type { ThemeName } from '@/engine/renderer/theme';
import { usePreferences } from '@/stores/preferences-store';

const media = window.matchMedia?.('(prefers-color-scheme: dark)');

export function resolveTheme(): ThemeName {
  const { theme } = usePreferences.getState();
  return theme === 'system' ? (media?.matches ? 'dark' : 'light') : theme;
}

/** Runs `listener` when the preference or the system theme changes. */
export function onThemeChange(listener: () => void): () => void {
  media?.addEventListener('change', listener);
  const stop = usePreferences.subscribe(listener);
  return () => {
    media?.removeEventListener('change', listener);
    stop();
  };
}

export const useTheme = (): ThemeName => useSyncExternalStore(onThemeChange, resolveTheme);

/** Keeps the document's theme class in step with the preference. */
export function installTheme(): void {
  const apply = (): void => {
    const theme = resolveTheme();
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#131316' : '#FAFAFA');
  };
  apply();
  onThemeChange(apply);
}
