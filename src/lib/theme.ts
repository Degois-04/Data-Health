export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'datahealth-theme-v2';
export const LIGHT_THEME_COLOR = '#f4f9fb';
export const DARK_THEME_COLOR = '#0a1214';

export function resolveThemeMode(storedValue: string | null | undefined): ThemeMode {
  return storedValue === 'dark' ? 'dark' : 'light';
}

export function getThemeColor(mode: ThemeMode): string {
  return mode === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
}

export function getStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    return resolveThemeMode(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}

export function applyThemeMode(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const isDark = mode === 'dark';
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.classList.toggle('light', !isDark);
  root.setAttribute('data-theme-mode', mode);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', getThemeColor(mode));
  }

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function toggleThemeMode(currentIsDark: boolean): ThemeMode {
  const next: ThemeMode = currentIsDark ? 'light' : 'dark';
  applyThemeMode(next);
  return next;
}
