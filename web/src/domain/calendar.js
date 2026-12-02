// Datas de calendário como texto "AAAA-MM-DD" e horários "HH:MM", sem fuso horário.
//
// As contas de dia (somar dias, dia da semana, tamanho do mês) usam UTC internamente para não sofrer com
// horário de verão. Só localDateOf/localTimeOf/localEpoch convertem de/para o relógio local do aparelho.
// Usado por reminders.js, sleep.js, periodization.js e coach.js.

export const DAY_MS = 86_400_000;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const two = (n) => String(n).padStart(2, "0");

// Número do dia (dias desde 1970-01-01) ou null se a data não existir (ex.: "2026-02-30").
export function dayNumber(date) {
  if (typeof date !== "string" || !DATE_RE.test(date)) return null;
  const [y, m, d] = date.split("-").map(Number);
  const time = Date.UTC(y, m - 1, d);
  const check = new Date(time);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return Math.round(time / DAY_MS);
}

export const isValidDate = (date) => dayNumber(date) !== null;
export const isValidTime = (time) => typeof time === "string" && TIME_RE.test(time);

export function fromDayNumber(n) {
  const d = new Date(n * DAY_MS);
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
}

export const addDays = (date, days) => fromDayNumber(dayNumber(date) + days);
// b - a em dias.
export const diffDays = (a, b) => dayNumber(b) - dayNumber(a);
// 0 = domingo ... 6 = sábado (mesma convenção de Date.getDay e do Java `% 7`).
export const weekdayOf = (date) => new Date(dayNumber(date) * DAY_MS).getUTCDay();
export const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
// Segunda-feira da semana da data (semana de segunda a domingo, como em core/dates.js).
export const mondayOf = (date) => addDays(date, -((weekdayOf(date) + 6) % 7));

export function toMinutes(time) {
  if (!isValidTime(time)) return null;
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
export const fromMinutes = (minutes) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${two(Math.floor(m / 60))}:${two(m % 60)}`;
};

// Relógio local do aparelho.
export function localDateOf(time) {
  const d = new Date(time);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
export function localTimeOf(time) {
  const d = new Date(time);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}
export function localEpoch(date, time = "00:00") {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
}

// "2026-12-31" -> "31/12/2026".
export const formatDateBR = (date) => date.split("-").reverse().join("/");

// Lista "a, b e c".
export function joinPt(items) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
}
