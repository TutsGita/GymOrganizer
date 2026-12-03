import { signal } from "@preact/signals";

// Navegação: cada aba tem sua pilha de páginas. Voltar desempilha; tocar na aba ativa volta à raiz.
export const TABS = ["home", "train", "health", "history", "profile"];
const roots = () => Object.fromEntries(TABS.map((tab) => [tab, [{ name: tab }]]));

// Volta do app legado (frente C1): openLegacy guarda { tab, stacks } na sessionStorage e o boot restaura uma vez.
const NAV_KEY = "gym-organizer-nav";
function restoredNav() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(NAV_KEY) || "null");
    sessionStorage.removeItem(NAV_KEY);
    if (!saved || !TABS.includes(saved.tab)) return null;
    const stacks = roots();
    for (const tab of TABS) {
      const stack = saved.stacks?.[tab];
      if (Array.isArray(stack) && stack.length && stack.every((p) => p && typeof p.name === "string") && stack[0].name === tab) stacks[tab] = stack;
    }
    return { tab: saved.tab, stacks };
  } catch { return null; }
}
export function rememberNav() {
  try { sessionStorage.setItem(NAV_KEY, JSON.stringify(nav.value)); } catch { /* sem armazenamento */ }
}

export const nav = signal(restoredNav() || { tab: "home", stacks: roots() });
export const sheet = signal(null);          // { title?, render: (close) => jsx }
export const paletteOpen = signal(false);
export const workoutOpen = signal(false);
export const toastState = signal(null);     // { message, undo? }
export const confirmState = signal(null);

export const currentPage = () => nav.value.stacks[nav.value.tab].at(-1);

export function open(name, params = {}) {
  const { tab, stacks } = nav.value;
  sheet.value = null;
  paletteOpen.value = false;
  nav.value = { tab, stacks: { ...stacks, [tab]: [...stacks[tab], { name, ...params }] } };
  window.scrollTo?.(0, 0);
}

// Abre uma página dentro de outra aba, com a raiz da aba embaixo. openIn("health", "health") volta à raiz.
export function openIn(tab, name, params = {}) {
  const { stacks } = nav.value;
  sheet.value = null;
  paletteOpen.value = false;
  workoutOpen.value = false;
  nav.value = { tab, stacks: { ...stacks, [tab]: name === tab ? [{ name: tab }] : [{ name: tab }, { name, ...params }] } };
  window.scrollTo?.(0, 0);
}

export function switchTab(tab) {
  const { stacks } = nav.value;
  const next = nav.value.tab === tab ? { ...stacks, [tab]: [stacks[tab][0]] } : stacks;
  nav.value = { tab, stacks: next };
  window.scrollTo?.(0, 0);
}

// Voltar: fecha o que está por cima (confirmação, folha, busca, treino), depois desempilha a aba,
// depois volta para a Início. Na raiz da Início devolve false e o Android fecha o app.
// A1: guarda de saída. A página registra uma função que devolve true quando tratou o Voltar
// (ex.: abriu "Descartar alterações?"). setLeaveGuard devolve a função que remove o registro.
let leaveGuard = null;
export function setLeaveGuard(fn) {
  leaveGuard = fn;
  return () => { if (leaveGuard === fn) leaveGuard = null; };
}

export function back() {
  if (confirmState.value) { confirmState.value = null; return true; }
  if (sheet.value) { sheet.value = null; return true; }
  if (paletteOpen.value) { paletteOpen.value = false; return true; }
  if (workoutOpen.value) { workoutOpen.value = false; return true; }
  if (leaveGuard && leaveGuard()) return true; // A1: página com alterações não salvas pergunta antes
  const { tab, stacks } = nav.value;
  if (stacks[tab].length > 1) {
    nav.value = { tab, stacks: { ...stacks, [tab]: stacks[tab].slice(0, -1) } };
    return true;
  }
  if (tab !== "home") { nav.value = { tab: "home", stacks }; window.scrollTo?.(0, 0); return true; }
  return false;
}

let toastTimer;
export function toast(message, undo) {
  clearTimeout(toastTimer);
  toastState.value = { message, undo };
  toastTimer = setTimeout(() => { toastState.value = null; }, undo ? 5000 : 2500);
}

export const openSheet = (render, title) => { sheet.value = { render, title }; };
export const closeSheet = () => { sheet.value = null; };

// Folha de confirmação (substitui confirm()). O título nomeia o que será afetado; Cancelar recebe o foco.
export function confirm({ title, text, action, danger = false, onConfirm }) {
  confirmState.value = { title, text, action, danger, onConfirm };
}

// Troca a página do topo da pilha (ex.: do editor para a página salva).
export function replace(name, params = {}) {
  const { tab, stacks } = nav.value;
  nav.value = { tab, stacks: { ...stacks, [tab]: [...stacks[tab].slice(0, -1), { name, ...params }] } };
  window.scrollTo?.(0, 0);
}
