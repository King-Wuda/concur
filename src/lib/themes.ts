/**
 * The app's looks. Each is a dark theme with its own accent; the colours live
 * in globals.css under :root[data-theme="..."], and these are just enough to
 * draw a swatch and colour the phone's status bar.
 */

export const THEMES = [
  { id: "gold", name: "Black & gold", page: "#0b0b0c", surface: "#161618", accent: "#c9a24a", ink: "#edeae3" },
  { id: "steel", name: "Black & steel blue", page: "#0d0f12", surface: "#171b21", accent: "#5b8def", ink: "#e6eaf0" },
  { id: "crimson", name: "Black & crimson", page: "#090909", surface: "#151515", accent: "#c2272d", ink: "#f2f2f2" },
  { id: "emerald", name: "Black & emerald", page: "#0c0e0d", surface: "#151a17", accent: "#2fa36b", ink: "#e8ece9" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME: ThemeId = "gold";

/** The cookie that remembers the choice on this device. */
export const THEME_COOKIE = "theme";

export function isTheme(value: unknown): value is ThemeId {
  return typeof value === "string" && THEMES.some((theme) => theme.id === value);
}

export function themeOf(value: unknown): (typeof THEMES)[number] {
  return THEMES.find((theme) => theme.id === value) ?? THEMES[0];
}
