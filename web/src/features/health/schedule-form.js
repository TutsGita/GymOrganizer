// Formulário de lembrete ⇄ registro. Funções puras (testadas em tests/health-ui.test.js).
//
// O formulário guarda os campos de todos os presets ao mesmo tempo, para a pessoa poder trocar de
// "Todo dia" para "Dias da semana" e voltar sem perder o que escolheu. Só o preset escolhido vai para
// o `schedule` gravado.
import { isValidTime, weekdayOf } from "../../domain/calendar.js";
import { normalizeStock, parseAmount, stockStatus } from "../../domain/stock.js";

export const PRESETS = [
  ["daily", "Todo dia"],
  ["weekly", "Dias da semana"],
  ["monthly", "1 vez por mês"],
  ["interval", "A cada N dias"]
];

// Ordem do calendário brasileiro, domingo primeiro (0 = domingo, como em `schedule.weekdays`).
export const WEEKDAYS = [
  [0, "D", "Domingo"], [1, "S", "Segunda"], [2, "T", "Terça"], [3, "Q", "Quarta"],
  [4, "Q", "Quinta"], [5, "S", "Sexta"], [6, "S", "Sábado"]
];

export const KINDS = [["supplement", "Suplemento"], ["medicine", "Remédio"]];

// Horários sugeridos ao tocar em "Adicionar horário".
const SUGGESTED_TIMES = ["08:00", "20:00", "12:00", "22:00", "06:00", "14:00", "18:00"];

export function emptyForm({ today, kind = "supplement" }) {
  return {
    kind, name: "", dose: "", notes: "",
    type: "daily", times: ["08:00"],
    weekdays: [weekdayOf(today)], dayOfMonth: Number(today.slice(8, 10)), everyDays: 2,
    startDate: today, endDate: "",
    // Estoque: desligado por padrão. stockAmount é "quanto tenho agora".
    stockOn: false, stockAmount: "", stockPerDose: "1", stockUnit: kind === "medicine" ? "comprimidos" : "cápsulas"
  };
}

// Campos do estoque para o formulário: "tenho agora" começa com o que resta hoje.
export function stockFormFields(reminder, logs) {
  const status = stockStatus(reminder, logs);
  if (!status) return {};
  const text = (v) => String(v).replace(".", ",");
  return { stockOn: true, stockAmount: text(status.remaining), stockPerDose: text(status.perDose), stockUnit: status.unit, stockStart: status.remaining };
}

// Estoque a gravar. Se a pessoa não mexeu na quantidade nem na dose, a contagem continua de onde estava.
export function stockFromForm(form, existing, now = Date.now()) {
  if (!form.stockOn) return undefined;
  const amount = parseAmount(form.stockAmount);
  const perDose = parseAmount(form.stockPerDose);
  const unit = String(form.stockUnit || "").trim();
  const prev = existing?.stock;
  if (prev && amount === form.stockStart && perDose === prev.perDose) return { ...prev, unit: unit || prev.unit };
  return normalizeStock({ amount, perDose, unit }, now);
}

export function formFromReminder(reminder, { today }) {
  const base = emptyForm({ today, kind: reminder.kind });
  const s = reminder.schedule || {};
  return {
    ...base,
    name: reminder.name || "", dose: reminder.dose || "", notes: reminder.notes || "",
    type: s.type || "daily",
    times: Array.isArray(s.times) && s.times.length ? [...s.times] : base.times,
    weekdays: Array.isArray(s.weekdays) && s.weekdays.length ? [...s.weekdays] : base.weekdays,
    dayOfMonth: s.dayOfMonth ?? base.dayOfMonth,
    everyDays: s.everyDays ?? base.everyDays,
    startDate: s.startDate || today,
    endDate: s.endDate || ""
  };
}

// Número digitado ("5", " 5 ") vira número; vazio ou texto fica como está para a validação recusar.
const toNumber = (value) => {
  if (typeof value === "number") return value;
  const text = String(value ?? "").trim();
  return /^\d+$/.test(text) ? Number(text) : text;
};

export function scheduleFromForm(form) {
  // Campo de horário apagado na tela vira "" e simplesmente sai da lista.
  const schedule = { type: form.type, times: (form.times || []).filter((t) => t !== ""), startDate: form.startDate };
  if (form.type === "weekly") schedule.weekdays = [...(form.weekdays || [])].sort((a, b) => a - b);
  if (form.type === "monthly") schedule.dayOfMonth = toNumber(form.dayOfMonth);
  if (form.type === "interval") schedule.everyDays = toNumber(form.everyDays);
  if (form.endDate) schedule.endDate = form.endDate;
  return schedule;
}

// Entrada para validateReminder / normalizeReminder. `existing` preserva id, createdAt e active ao editar.
export function reminderInput(form, { profileId, existing = null, id, now = Date.now() } = {}) {
  const input = {
    profileId, kind: form.kind, name: form.name, dose: form.dose, notes: form.notes,
    schedule: scheduleFromForm(form), active: existing ? existing.active !== false : true
  };
  const stock = stockFromForm(form, existing, now);
  if (stock) input.stock = stock;
  if (existing) { input.id = existing.id; if (Number.isFinite(existing.createdAt)) input.createdAt = existing.createdAt; }
  else if (id) input.id = id;
  return input;
}

// Próximo horário sugerido: o primeiro da lista que ainda não foi usado, ou uma hora depois do último.
export function suggestTime(times) {
  const used = new Set(times);
  const free = SUGGESTED_TIMES.find((t) => !used.has(t));
  if (free) return free;
  const last = [...times].filter(isValidTime).sort().at(-1) || "08:00";
  for (let step = 1; step < 24; step++) {
    const h = (Number(last.slice(0, 2)) + step) % 24;
    const candidate = `${String(h).padStart(2, "0")}:${last.slice(3)}`;
    if (!used.has(candidate)) return candidate;
  }
  return last;
}

// Liga ou desliga um dia da semana, mantendo a lista em ordem.
export function toggleWeekday(days, day) {
  const set = new Set(days);
  if (set.has(day)) set.delete(day); else set.add(day);
  return [...set].sort((a, b) => a - b);
}

// Ordem dos campos na tela, para focar o primeiro com erro ao salvar.
export const FIELD_ORDER = ["kind", "name", "dose", "type", "weekdays", "dayOfMonth", "everyDays", "times", "startDate", "endDate", "stockAmount", "stockPerDose", "stockUnit", "notes"];
