// The reader picks System, Light or Dark, as in the other Dr.XAS apps. Only an
// explicit Light or Dark is stored; no saved choice means follow the system.
// index.html applies the same rule before the first paint, so keep the two in step.
export const THEME_STORAGE_KEY = 'xasprep-theme';
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

export function readThemePreference() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

export function saveThemePreference(preference) {
  try {
    if (preference === 'light' || preference === 'dark') localStorage.setItem(THEME_STORAGE_KEY, preference);
    else localStorage.removeItem(THEME_STORAGE_KEY);
  } catch { /* The choice still applies for this visit. */ }
}

export function systemPrefersDark() {
  try { return window.matchMedia(SYSTEM_DARK_QUERY).matches; } catch { return false; }
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}
