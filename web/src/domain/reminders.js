// Lembretes de remédio e suplemento: recorrência, doses do dia, adesão, resumo em texto e validação.
//
// API (detalhes e exemplos em web/docs-domain.md):
//   scheduleOccursOn(schedule, "AAAA-MM-DD")        -> boolean
//   occurrencesOn(reminder, "AAAA-MM-DD")           -> ["HH:MM", ...]  ([] se pausado ou fora do dia)
//   nextOccurrence(reminder, from)                  -> { date, time, at } | null
//   dueToday(reminders, logs, now, opções)          -> [{ reminderId, time, status: pendente|tomado|atrasado|pulado, ... }]
//   adherence(reminder, logs, dias, now)            -> { expected, taken, skipped, missed, rate, percent }
//   summarizeSchedule(schedule)                     -> "Todo dia às 08:00"
//   validateReminder(input)                         -> { valid, errors: { campo: "mensagem" } }
//   normalizeReminder(input, { now, id })           -> registro limpo para gravar em `reminders`
//   logId / makeLog / logsFromNativeEvents / mergeLogs / toNativeRules
//
// Regras (espelhadas em app/src/main/java/com/gymorganizer/app/ReminderRule.java e ReminderCalc.java):
// - Datas são do calendário local ("AAAA-MM-DD"), horários "HH:MM" de 00:00 a 23:59; horários repetidos
//   contam uma vez e são ordenados.
// - startDate e endDate são inclusivos. Antes de startDate ou depois de endDate não há dose.
// - daily: todo dia. weekly: nos `weekdays` (0 = domingo ... 6 = sábado).
// - monthly: no `dayOfMonth`; em mês mais curto cai no último dia (31 -> 30/04, 28 ou 29/02).
// - interval: a cada `everyDays` dias contando de startDate (startDate é sempre dia de dose).
// - nextOccurrence procura no máximo max(800, 2 × everyDays + 2) dias à frente, como o Java.
// - Lembrete com `active: false` está pausado: não tem doses (o Java só recebe os ativos).
import {
  DATE_RE, addDays, dayNumber, daysInMonth, formatDateBR, isValidDate, isValidTime, joinPt,
  localDateOf, localEpoch, localTimeOf, toMinutes, weekdayOf
} from "./calendar.js";

export const REMINDER_KINDS = { medicine: "Remédio", supplement: "Suplemento" };
export const SCHEDULE_TYPES = { daily: "Todo dia", weekly: "Dias da semana", monthly: "Uma vez por mês", interval: "A cada N dias" };
export const LOG_STATUSES = { taken: "Tomado", skipped: "Pulado", snoozed: "Adiado" };
export const DUE_STATUSES = { pendente: "Pendente", tomado: "Tomado", atrasado: "Atrasado", pulado: "Pulado" };
export const WEEKDAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

// Uma dose passa de "pendente" para "atrasado" 30 min depois do horário.
export const LATE_AFTER_MINUTES = 30;
// Mesmo tempo do botão "Adiar 15 min" da notificação (Reminders.java).
export const SNOOZE_MINUTES = 15;
// Limites iguais aos do Java (ReminderRule.parse).
export const REMINDER_LIMITS = { name: 80, dose: 80, notes: 500, times: 24, everyDays: 365 };
const ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
// Aceita número ou texto numérico ("5"), como o optInt do Java; vazio vira NaN.
const toInt = (value) => (value === null || value === undefined || value === "" || typeof value === "boolean" ? NaN : Number(value));
const capitalize = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);

// Horários válidos, sem repetição, em ordem.
export function scheduleTimes(schedule) {
  const times = Array.isArray(schedule?.times) ? schedule.times.filter(isValidTime) : [];
  return [...new Set(times)].sort();
}

const weekdaysOf = (schedule) => [...new Set((Array.isArray(schedule?.weekdays) ? schedule.weekdays : []).map(toInt).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);

// A regra de recorrência cai neste dia? (ignora horários e se o lembrete está pausado)
export function scheduleOccursOn(schedule, date) {
  const day = dayNumber(date);
  const start = dayNumber(schedule?.startDate);
  if (day === null || start === null || day < start) return false;
  const end = schedule.endDate ? dayNumber(schedule.endDate) : null;
  if (end !== null && day > end) return false;
  switch (schedule.type) {
    case "daily": return true;
    case "weekly": return weekdaysOf(schedule).includes(weekdayOf(date));
    case "monthly": {
      const target = toInt(schedule.dayOfMonth);
      if (!Number.isInteger(target) || target < 1 || target > 31) return false;
      const [y, m, d] = date.split("-").map(Number);
      return d === Math.min(target, daysInMonth(y, m));
    }
    case "interval": {
      const every = toInt(schedule.everyDays);
      return Number.isInteger(every) && every >= 1 && (day - start) % every === 0;
    }
    default: return false;
  }
}

// Horários de dose do lembrete na data. Pausado ou fora da regra: [].
export function occurrencesOn(reminder, date) {
  if (!reminder || reminder.active === false) return [];
  return scheduleOccursOn(reminder.schedule, date) ? scheduleTimes(reminder.schedule) : [];
}

// Converte `from` em { date, after } onde `after` é o minuto a partir do qual (exclusivo) vale a busca.
function startPoint(from) {
  if (typeof from === "string" && DATE_RE.test(from)) return { date: from, after: -1 };
  if (typeof from === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(from)) return { date: from.slice(0, 10), after: toMinutes(from.slice(11, 16)) ?? -1 };
  const time = from instanceof Date ? from.getTime() : Number(from);
  return { date: localDateOf(time), after: toMinutes(localTimeOf(time)) };
}

// Próxima dose. `from` pode ser:
// - "AAAA-MM-DD": a partir do começo desse dia (inclusive);
// - "AAAA-MM-DDTHH:MM", número (epoch ms) ou Date: estritamente depois desse minuto, como o Java.
// Devolve { date, time, at } (at = epoch ms no relógio local) ou null se a série acabou ou está pausada.
export function nextOccurrence(reminder, from = Date.now()) {
  if (!reminder || reminder.active === false || !isObject(reminder.schedule)) return null;
  const schedule = reminder.schedule;
  const times = scheduleTimes(schedule);
  if (!times.length || !isValidDate(schedule.startDate)) return null;
  let { date, after } = startPoint(from);
  if (!isValidDate(date)) return null;
  if (date < schedule.startDate) { date = schedule.startDate; after = -1; }
  const every = Number(schedule.everyDays) || 1;
  const limit = Math.max(800, every * 2 + 2);
  for (let i = 0; i < limit; i++, date = addDays(date, 1), after = -1) {
    if (schedule.endDate && date > schedule.endDate) return null;
    if (!scheduleOccursOn(schedule, date)) continue;
    const time = times.find((t) => toMinutes(t) > after);
    if (time) return { date, time, at: localEpoch(date, time) };
  }
  return null;
}

// Id fixo de uma dose: marcar de novo (adiar, depois tomar) substitui o registro anterior.
export const logId = (reminderId, date, time) => `${reminderId}:${date}:${time}`;

export function makeLog(reminder, date, time, status, at = Date.now()) {
  return { id: logId(reminder.id, date, time), reminderId: reminder.id, profileId: reminder.profileId, date, time, status, at };
}

// Último registro de cada dose (maior `at`).
function latestByDose(logs) {
  const map = new Map();
  for (const log of logs || []) {
    if (!log) continue;
    const key = logId(log.reminderId, log.date, log.time);
    const previous = map.get(key);
    if (!previous || (log.at ?? 0) >= (previous.at ?? 0)) map.set(key, log);
  }
  return map;
}

// Dose marcada para antes de o lembrete existir (criado às 15:00, dose das 08:00): não é cobrada.
const beforeCreation = (reminder, date, time) => Number.isFinite(reminder.createdAt) && localEpoch(date, time) < reminder.createdAt;

// Doses de hoje de todos os lembretes ativos, em ordem de horário. Doses de antes da criação do lembrete
// só aparecem se tiverem registro.
// status: "tomado" | "pulado" | "pendente" (ainda no prazo, ou adiada há menos de 15 min) | "atrasado"
// (passou `lateAfterMinutes` do horário sem registro). `log` é o registro da dose, se houver.
export function dueToday(reminders, logs, now = Date.now(), { lateAfterMinutes = LATE_AFTER_MINUTES } = {}) {
  const today = localDateOf(now);
  const nowMinutes = toMinutes(localTimeOf(now));
  const index = latestByDose(logs);
  const out = [];
  for (const reminder of reminders || []) {
    for (const time of occurrencesOn(reminder, today)) {
      const log = index.get(logId(reminder.id, today, time)) || null;
      if (!log && beforeCreation(reminder, today, time)) continue;
      const minutes = toMinutes(time);
      let status;
      let snoozedUntil = null;
      if (log?.status === "taken") status = "tomado";
      else if (log?.status === "skipped") status = "pulado";
      else {
        if (log?.status === "snoozed") snoozedUntil = (log.at ?? 0) + SNOOZE_MINUTES * 60_000;
        status = (snoozedUntil && now < snoozedUntil) || nowMinutes < minutes + lateAfterMinutes ? "pendente" : "atrasado";
      }
      out.push({
        reminderId: reminder.id, reminder, name: reminder.name, kind: reminder.kind, dose: reminder.dose || "",
        date: today, time, at: localEpoch(today, time), minutesUntil: minutes - nowMinutes, status, log, snoozedUntil
      });
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time) || String(a.name).localeCompare(String(b.name)));
}

// Adesão nos últimos `days` dias (hoje incluso). Contam como esperadas as doses da regra a partir do maior
// entre startDate e o momento da criação (dose sem registro de antes da criação não conta); as de hoje só depois de atrasadas ou já registradas. Lembrete pausado
// não tem doses esperadas (rate null). rate = tomadas / esperadas.
export function adherence(reminder, logs, days = 7, now = Date.now(), { lateAfterMinutes = LATE_AFTER_MINUTES } = {}) {
  const empty = { days, expected: 0, taken: 0, skipped: 0, missed: 0, rate: null, percent: null };
  if (!reminder || !isObject(reminder.schedule)) return empty;
  if (reminder.active === false) return { ...empty, paused: true };
  const today = localDateOf(now);
  const nowMinutes = toMinutes(localTimeOf(now));
  const index = latestByDose((logs || []).filter((log) => log?.reminderId === reminder.id));
  let first = addDays(today, -(Math.max(1, days) - 1));
  if (reminder.schedule.startDate > first) first = reminder.schedule.startDate;
  if (Number.isFinite(reminder.createdAt)) { const created = localDateOf(reminder.createdAt); if (created > first) first = created; }
  const times = scheduleTimes(reminder.schedule);
  let expected = 0, taken = 0, skipped = 0;
  for (let date = first; date <= today; date = addDays(date, 1)) {
    if (!scheduleOccursOn(reminder.schedule, date)) continue;
    for (const time of times) {
      const status = index.get(logId(reminder.id, date, time))?.status;
      if (!status && beforeCreation(reminder, date, time)) continue;
      if (date === today && !status && nowMinutes < toMinutes(time) + lateAfterMinutes) continue;
      if (date === today && status === "snoozed" && nowMinutes < toMinutes(time) + lateAfterMinutes) continue;
      expected++;
      if (status === "taken") taken++;
      else if (status === "skipped") skipped++;
    }
  }
  const rate = expected ? taken / expected : null;
  return { days, expected, taken, skipped, missed: expected - taken - skipped, rate, percent: rate === null ? null : Math.round(rate * 100) };
}

function weekdaysText(days) {
  if (days.length === 7) return "Todo dia";
  if (days.join() === "1,2,3,4,5") return "De segunda a sexta";
  if (days.length === 1) return `${days[0] === 0 || days[0] === 6 ? "Todo" : "Toda"} ${WEEKDAY_NAMES[days[0]]}`;
  const mondayFirst = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return capitalize(joinPt(mondayFirst.map((d) => WEEKDAY_NAMES[d])));
}

// Texto curto da regra: "Todo dia às 08:00", "Toda segunda às 20:00", "Dia 5 de cada mês às 09:00",
// "A cada 3 dias às 09:00", "Todo dia às 08:00 e 20:00". Com endDate, termina em " até 31/12/2026".
export function summarizeSchedule(schedule) {
  if (!isObject(schedule)) return "";
  const times = scheduleTimes(schedule);
  const at = times.length ? ` às ${joinPt(times)}` : "";
  let text;
  switch (schedule.type) {
    case "daily": text = "Todo dia"; break;
    case "weekly": text = weekdaysOf(schedule).length ? weekdaysText(weekdaysOf(schedule)) : "Nenhum dia escolhido"; break;
    case "monthly": {
      const dom = toInt(schedule.dayOfMonth);
      text = `Dia ${dom} de cada mês${dom >= 29 ? " (ou o último dia do mês)" : ""}`;
      break;
    }
    case "interval": {
      const every = toInt(schedule.everyDays);
      text = every === 1 ? "Todo dia" : every === 2 ? "Dia sim, dia não" : `A cada ${every} dias`;
      break;
    }
    default: return "";
  }
  return text + at + (schedule.endDate && isValidDate(schedule.endDate) ? ` até ${formatDateBR(schedule.endDate)}` : "");
}

// Valida o que vem do formulário. Mensagens curtas em português, por campo.
export function validateReminder(input) {
  const errors = {};
  const r = isObject(input) ? input : {};
  if (r.id !== undefined && (typeof r.id !== "string" || !ID_RE.test(r.id))) errors.id = "Identificador inválido.";
  if (!r.profileId) errors.profileId = "Perfil não informado.";
  if (!Object.hasOwn(REMINDER_KINDS, r.kind)) errors.kind = "Escolha remédio ou suplemento.";
  const name = typeof r.name === "string" ? r.name.trim() : "";
  if (!name) errors.name = "Informe o nome.";
  else if (name.length > REMINDER_LIMITS.name) errors.name = `Use até ${REMINDER_LIMITS.name} caracteres.`;
  if (r.dose !== undefined && r.dose !== null && (typeof r.dose !== "string" || r.dose.trim().length > REMINDER_LIMITS.dose)) errors.dose = `Use até ${REMINDER_LIMITS.dose} caracteres na dose.`;
  if (r.notes !== undefined && r.notes !== null && (typeof r.notes !== "string" || r.notes.length > REMINDER_LIMITS.notes)) errors.notes = `Use até ${REMINDER_LIMITS.notes} caracteres nas observações.`;

  const s = r.schedule;
  if (!isObject(s)) { errors.schedule = "Defina quando tomar."; return { valid: false, errors }; }
  if (!Object.hasOwn(SCHEDULE_TYPES, s.type)) errors.type = "Escolha a frequência.";
  const times = Array.isArray(s.times) ? s.times : [];
  const invalid = times.find((t) => !isValidTime(t));
  if (!times.length) errors.times = "Adicione pelo menos um horário.";
  else if (invalid !== undefined) errors.times = `Horário inválido: ${String(invalid)}. Use HH:MM, de 00:00 a 23:59.`;
  // O Java conta a lista como veio (com repetidos) e descarta o lembrete inteiro se passar de 24.
  else if (times.length > REMINDER_LIMITS.times) errors.times = `Use no máximo ${REMINDER_LIMITS.times} horários por dia.`;

  if (s.type === "weekly") {
    const days = Array.isArray(s.weekdays) ? s.weekdays : [];
    if (!days.length) errors.weekdays = "Escolha pelo menos um dia da semana.";
    else if (days.length > 7 || days.map(toInt).some((d) => !Number.isInteger(d) || d < 0 || d > 6)) errors.weekdays = "Dia da semana inválido.";
  }
  const dom = toInt(s.dayOfMonth);
  const every = toInt(s.everyDays);
  if (s.type === "monthly" && !(Number.isInteger(dom) && dom >= 1 && dom <= 31)) errors.dayOfMonth = "Escolha um dia entre 1 e 31.";
  if (s.type === "interval" && !(Number.isInteger(every) && every >= 1 && every <= REMINDER_LIMITS.everyDays)) errors.everyDays = `Informe um intervalo entre 1 e ${REMINDER_LIMITS.everyDays} dias.`;

  if (!s.startDate) errors.startDate = "Informe a data de início.";
  else if (!isValidDate(s.startDate)) errors.startDate = "Data de início inválida.";
  if (s.endDate !== undefined && s.endDate !== null && s.endDate !== "") {
    if (!isValidDate(s.endDate)) errors.endDate = "Data final inválida.";
    else if (isValidDate(s.startDate) && s.endDate < s.startDate) errors.endDate = "A data final não pode ser antes do início.";
  }
  return { valid: !Object.keys(errors).length, errors };
}

// Registro pronto para gravar: textos aparados, horários ordenados e só os campos da frequência escolhida.
// Não valida; chame validateReminder antes. Sem `id`, gera um a partir de `now` (passe um id próprio se
// puder criar dois no mesmo milissegundo).
export function normalizeReminder(input, { now = Date.now(), id } = {}) {
  const s = input.schedule || {};
  const schedule = { type: s.type, times: scheduleTimes(s), startDate: s.startDate };
  if (s.type === "weekly") schedule.weekdays = weekdaysOf(s);
  if (s.type === "monthly") schedule.dayOfMonth = toInt(s.dayOfMonth);
  if (s.type === "interval") schedule.everyDays = toInt(s.everyDays);
  if (s.endDate) schedule.endDate = s.endDate;
  const out = {
    id: input.id || id || `lembrete-${Number(now).toString(36)}`,
    profileId: input.profileId,
    kind: input.kind,
    name: String(input.name || "").trim(),
    schedule,
    active: input.active !== false,
    createdAt: Number.isFinite(input.createdAt) ? input.createdAt : now
  };
  const dose = typeof input.dose === "string" ? input.dose.trim() : "";
  const notes = typeof input.notes === "string" ? input.notes.trim() : "";
  if (dose) out.dose = dose;
  if (notes) out.notes = notes;
  // Estoque (domain/stock.js): já vem normalizado pelo formulário; aqui só é preservado.
  const st = input.stock;
  if (isObject(st) && Number.isFinite(st.amount) && st.amount >= 0 && st.amount <= 100_000 && st.perDose > 0 && st.perDose <= 10_000) {
    out.stock = {
      amount: st.amount, perDose: st.perDose,
      unit: typeof st.unit === "string" && st.unit.trim() ? st.unit.trim().slice(0, 20) : "unidades",
      setAt: Number.isFinite(st.setAt) ? st.setAt : now
    };
  }
  return out;
}

// Junta registros: por dose, fica o de maior `at`.
export function mergeLogs(existing, incoming) {
  return [...latestByDose([...(existing || []), ...(incoming || [])]).values()];
}

// Eventos que o Android acumula quando a pessoa toca em "Tomei" ou "Adiar 15 min" na notificação
// (Reminders.pullEvents: [{ reminderId, date, time, status, at }]) viram registros de `reminderLog`.
// Eventos de lembretes que não existem mais ou fora do formato são ignorados.
export function logsFromNativeEvents(events, reminders) {
  const byId = new Map((reminders || []).map((r) => [r.id, r]));
  const out = [];
  for (const event of Array.isArray(events) ? events : []) {
    const reminder = byId.get(event?.reminderId);
    if (!reminder || !Object.hasOwn(LOG_STATUSES, event.status) || !isValidDate(event.date) || !isValidTime(event.time)) continue;
    out.push(makeLog(reminder, event.date, event.time, event.status, Number(event.at) || 0));
  }
  return mergeLogs([], out);
}

// Lista para GymReminders.sync (ReminderRule.parse): só lembretes ativos e válidos.
// `profileNameOf(profileId)` (opcional) dá o nome do perfil para o texto da notificação.
export function toNativeRules(reminders, { profileNameOf } = {}) {
  return (reminders || [])
    .filter((r) => r && r.active !== false && validateReminder(r).valid)
    .map((r) => {
      const clean = normalizeReminder(r);
      const rule = { id: clean.id, name: clean.name, kind: clean.kind, dose: clean.dose || "", schedule: clean.schedule };
      const profileName = profileNameOf?.(r.profileId);
      if (profileName) rule.profileName = String(profileName);
      return rule;
    });
}
