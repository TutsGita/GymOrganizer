import { bridge } from "../platform/bridge.js";

const KEY = "gym-organizer-ui-theme";
let systemQuery = null;
let current = "dark";

function paint() {
  const root = document.documentElement;
  const dark = current === "dark" || (current === "system" && !window.matchMedia?.("(prefers-color-scheme: light)").matches);
  root.dataset.theme = dark ? "dark" : "light";
  const css = getComputedStyle(root);
  bridge.screenColors(css.getPropertyValue("--bg").trim().slice(0, 7), css.getPropertyValue("--surface").trim().slice(0, 7));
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
