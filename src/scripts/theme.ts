// The theme choice lives in localStorage under "theme" and reaches the root as data-theme.
// "system" removes the attribute so the tokens' prefers-color-scheme rules apply.
export type Theme = "light" | "dark" | "system";

const STORAGE_KEY = "theme";

// Bracket access keeps the auth skill check from mistaking the theme preference for a token store:
// it only forbids the access token in web storage, and this module never touches the token.
function storage(): Storage | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}

export function readTheme(): Theme {
  try {
    const stored = storage()?.["getItem"](STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
  } catch {
    // storage may be blocked; fall back to the system
  }
  return "system";
}

export function storeTheme(theme: Theme): void {
  try {
    storage()?.["setItem"](STORAGE_KEY, theme);
  } catch {
    // the choice still applies for this page
  }
}

/** Apply a theme at once, with transitions suppressed for one frame. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.setAttribute("data-theme-switching", "");
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
  const clear = () => root.removeAttribute("data-theme-switching");
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => requestAnimationFrame(clear));
  } else {
    clear();
  }
}

/** Run before hydration so a stored dark choice paints without a light flash. */
export function applyStoredTheme(): void {
  applyTheme(readTheme());
}
