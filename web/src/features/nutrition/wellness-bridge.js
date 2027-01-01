// Ponte GymWellness (WellnessBridge.java) do jeito que o legado usa (assets/wellness.js):
// request(id, operation, argument) e a resposta chega em window.finishWellness(id, value, error).
// Operações: "taco-index" → [[id, descrição]], "taco-food" (id) → alimento, "product" (código) → alimento | false,
// "barcode" → código lido | false (cancelado), "reminder" ("início,fim,intervalo") → true.
// Fica na feature para não mexer em platform/bridge.js (frente D); pode migrar para lá depois.
const pending = new Map();
let nextId = 0;

function finish(id, value, error) {
  const reply = pending.get(id);
  if (!reply) return;
  pending.delete(id);
  clearTimeout(reply.timeout);
  if (error) reply.reject(new Error(error)); else reply.resolve(value);
}

export const hasWellness = () => typeof window !== "undefined" && Boolean(window.GymWellness);

export function wellnessRequest(operation, argument = "") {
  return new Promise((resolve, reject) => {
    if (!hasWellness()) { reject(new Error("Disponível no app Android.")); return; }
    window.finishWellness = finish;
    const id = ++nextId;
    const timeout = setTimeout(() => finish(id, null, "Tempo de espera esgotado. Tente novamente."), 120000);
    pending.set(id, { resolve, reject, timeout });
    try { window.GymWellness.request(id, operation, String(argument)); }
    catch { finish(id, null, "Não foi possível concluir a operação."); }
  });
}

// Horário do lembrete de água salvo no Android ("8,21,0" sem ponte ou sem permissão).
export function waterReminderText() {
  try { return window.GymWellness?.reminder?.() || "8,21,0"; } catch { return "8,21,0"; }
}

let tacoIndex = null;
let tacoRequest = null;
export async function loadTacoIndex() {
  if (tacoIndex) return tacoIndex;
  tacoRequest ??= wellnessRequest("taco-index").then((index) => { tacoIndex = Array.isArray(index) ? index : []; return tacoIndex; })
    .finally(() => { tacoRequest = null; });
  return tacoRequest;
}
