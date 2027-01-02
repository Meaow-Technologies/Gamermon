/** Persisted UI theme (light/dark) and Monopoly board edition (modern/vintage/mythology/xianxia). */

export type UiTheme = "dark" | "light";
export type BoardEdition = "modern" | "vintage" | "mythology" | "xianxia";

const BOARD_EDITIONS: readonly BoardEdition[] = ["modern", "vintage", "mythology", "xianxia"];

const THEME_KEY = "gm_theme";
const EDITION_KEY = "gm_edition";

function readStorage<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const val = window.localStorage.getItem(key);
    return val && (allowed as readonly string[]).includes(val) ? (val as T) : fallback;
  } catch {
    return fallback;
  }
}

export const prefs = $state({
  theme: readStorage<UiTheme>(THEME_KEY, ["dark", "light"], "dark"),
  edition: readStorage<BoardEdition>(EDITION_KEY, BOARD_EDITIONS, "modern"),
});

export function applyPreferences(): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = prefs.theme;
  document.documentElement.dataset.edition = prefs.edition;
  try {
    window.localStorage.setItem(THEME_KEY, prefs.theme);
    window.localStorage.setItem(EDITION_KEY, prefs.edition);
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function toggleTheme(): void {
  prefs.theme = prefs.theme === "dark" ? "light" : "dark";
  applyPreferences();
}

export function setEdition(edition: BoardEdition): void {
  prefs.edition = edition;
  applyPreferences();
}
