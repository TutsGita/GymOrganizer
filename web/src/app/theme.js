import { bridge } from "../platform/bridge.js";

const KEY = "gym-organizer-ui-theme";

// Escuro é o padrão. "system" segue o Android.
export function applyTheme(theme = "dark") {
  const root = document.documentElement;
  const dark = theme === "dark" || (theme === "system" && !window.matchMedia?.("(prefers-color-scheme: light)").matches);
  root.dataset.theme = dark ? "dark" : "light";
  try { localStorage.setItem(KEY, theme); } catch { /* sem armazenamento */ }
  const css = getComputedStyle(root);
  bridge.screenColors(css.getPropertyValue("--bg").trim().slice(0, 7), css.getPropertyValue("--surface").trim().slice(0, 7));
}

export function initialTheme() {
  try { return localStorage.getItem(KEY) || "dark"; } catch { return "dark"; }
}
