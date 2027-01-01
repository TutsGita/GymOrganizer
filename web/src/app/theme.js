import { bridge } from "../platform/bridge.js";

const KEY = "gym-organizer-ui-theme";
let systemQuery = null;
let current = "dark";

// O Android só aceita #rrggbb, e o compilador encurta cores (#ffffff vira #fff).
export function hex6(color) {
  const value = color.trim();
  return value.length < 7 ? value.replace(/[0-9a-f]/gi, "$&$&") : value.slice(0, 7);
}

function paint() {
  const root = document.documentElement;
  const dark = current === "dark" || (current === "system" && !window.matchMedia?.("(prefers-color-scheme: light)").matches);
  root.dataset.theme = dark ? "dark" : "light";
  const css = getComputedStyle(root);
  bridge.screenColors(hex6(css.getPropertyValue("--bg")), hex6(css.getPropertyValue("--surface")));
}

// Escuro é o padrão. "system" segue o Android, inclusive quando o tema do sistema muda com o app aberto.
export function applyTheme(theme = "dark") {
  current = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* sem armazenamento */ }
  if (!systemQuery && window.matchMedia) {
    systemQuery = window.matchMedia("(prefers-color-scheme: light)");
    systemQuery.addEventListener?.("change", () => { if (current === "system") paint(); });
  }
  paint();
}

export function initialTheme() {
  try { return localStorage.getItem(KEY) || "dark"; } catch { return "dark"; }
}
