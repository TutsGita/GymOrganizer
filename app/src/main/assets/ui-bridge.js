"use strict";

// Ponte visual 0.7: o app legado segue o tema da interface nova (gym-organizer-ui-theme, gravado por
// web/src/app/theme.js) em vez dos temas Dracula antigos. Quando a tela foi aberta pela interface nova
// (index.html#<tela>), a barra de abas some e o cabeçalho da página vira uma barra superior com Voltar.
// Carregado logo depois de themes.js (sem defer), para o tema valer antes da primeira pintura.
(function () {
  const root = document.documentElement;
  let preference = "dark";
  try { preference = localStorage.getItem("gym-organizer-ui-theme") || "dark"; } catch { /* sem armazenamento */ }
  const light = preference === "light" ||
    (preference === "system" && window.matchMedia?.("(prefers-color-scheme: light)").matches);
  const effective = light ? "light" : "dark";
  // themes.js declara `currentTheme` no escopo global; o syncTheme dele reaplica e avisa as barras do Android.
  try { currentTheme = effective; } catch { /* themes.js ausente */ }
  root.dataset.theme = effective;
  root.dataset.ui = "06";

  const embedded = location.hash.length > 1;
  if (embedded) root.dataset.embedded = "";

  // Saúde (nutrição e água) usa o verde-água; o resto, a lima.
  const HEALTH_PAGES = ["nutrition", "water"];

  function decorate() {
    let current = "";
    try { current = page; } catch { /* app.js ainda não carregou */ }
    if (HEALTH_PAGES.includes(current)) root.dataset.area = "health"; else delete root.dataset.area;
    if (!embedded) return;
    const bar = document.querySelector("#screen > header.bar");
    if (!bar || bar.querySelector('[data-action="back"]')) return;
    // Tela raiz do legado: põe o Voltar que devolve à interface nova (o back() do app.js faz isso).
    const button = document.createElement("button");
    button.type = "button";
    button.className = "icon-button";
    button.dataset.action = "back";
    button.setAttribute("aria-label", "Voltar");
    button.title = "Voltar";
    try { button.innerHTML = glyph("back"); } catch { button.textContent = "Voltar"; }
    bar.prepend(button);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const screen = document.querySelector("#screen");
    decorate();
    if (screen) new MutationObserver(decorate).observe(screen, { childList: true });
  }, { once: true });
})();
