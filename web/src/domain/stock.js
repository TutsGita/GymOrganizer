// Estoque de remédio ou suplemento: quanto resta e para quantos dias.
//
// `reminder.stock` = { amount, perDose, unit, setAt }
// - amount: quantidade que a pessoa tinha em `setAt` (epoch ms), na unidade `unit`;
// - perDose: quanto sai a cada dose marcada como tomada.
// O que resta não é gravado: é amount − perDose × (doses tomadas marcadas a partir de setAt). Assim,
// "Desfazer" uma dose devolve a quantidade sozinho, e "Tomei" na notificação desconta quando o app abre.
import { scheduleTimes } from "./reminders.js";

export const STOCK_UNITS = ["cápsulas", "comprimidos", "g", "ml", "doses"];
export const STOCK_LIMITS = { amount: 100_000, perDose: 10_000, unit: 20 };
// Abaixo disso o estoque aparece como "acabando".
export const STOCK_LOW_DAYS = 7;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// "2,5" ou " 30 " viram número; vazio ou texto inválido vira NaN.
export function parseAmount(value) {
  if (typeof value === "number") return value;
  const text = String(value ?? "").trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

// Média de doses por dia da regra (para estimar a duração do estoque).
export function dosesPerDay(schedule) {
  const times = scheduleTimes(schedule).length;
  if (!isObject(schedule) || !times) return 0;
  switch (schedule.type) {
    case "daily": return times;
    case "weekly": return (times * (Array.isArray(schedule.weekdays) ? new Set(schedule.weekdays).size : 0)) / 7;
    case "monthly": return times / 30.44;
    case "interval": return Number(schedule.everyDays) >= 1 ? times / Number(schedule.everyDays) : 0;
    default: return 0;
  }
}

// Valida os campos do estoque. Devolve { campo: mensagem } (vazio se estiver tudo certo).
export function validateStock(stock) {
  const errors = {};
  if (!isObject(stock)) return errors;
  const amount = parseAmount(stock.amount);
  const perDose = parseAmount(stock.perDose);
  if (!Number.isFinite(amount) || amount < 0 || amount > STOCK_LIMITS.amount) errors.stockAmount = "Informe quanto você tem agora (número, até 100.000).";
  if (!Number.isFinite(perDose) || perDose <= 0 || perDose > STOCK_LIMITS.perDose) errors.stockPerDose = "Informe quanto sai por dose (maior que zero).";
  if (typeof stock.unit === "string" && stock.unit.trim().length > STOCK_LIMITS.unit) errors.stockUnit = `Use até ${STOCK_LIMITS.unit} caracteres na unidade.`;
  return errors;
}

export function normalizeStock(stock, now = Date.now()) {
  if (!isObject(stock)) return null;
  const unit = typeof stock.unit === "string" && stock.unit.trim() ? stock.unit.trim().slice(0, STOCK_LIMITS.unit) : "unidades";
  return {
    amount: parseAmount(stock.amount),
    perDose: parseAmount(stock.perDose),
    unit,
    setAt: Number.isFinite(stock.setAt) ? stock.setAt : now
  };
}

const round = (value) => Math.round(value * 100) / 100;

// Situação do estoque, ou null se o lembrete não controla estoque.
// { remaining, unit, perDose, dosesLeft, daysLeft (null se a regra não tem doses), low, empty }
export function stockStatus(reminder, logs) {
  const stock = reminder?.stock;
  if (!isObject(stock) || !Number.isFinite(stock.amount) || !(stock.perDose > 0)) return null;
  const setAt = Number.isFinite(stock.setAt) ? stock.setAt : 0;
  let taken = 0;
  for (const log of logs || []) {
    if (log?.reminderId === reminder.id && log.status === "taken" && (log.at ?? 0) >= setAt) taken++;
  }
  const remaining = Math.max(0, round(stock.amount - stock.perDose * taken));
  const dosesLeft = Math.floor(remaining / stock.perDose + 1e-9);
  const perDay = reminder.active === false ? 0 : dosesPerDay(reminder.schedule);
  const daysLeft = perDay > 0 ? Math.floor(dosesLeft / perDay) : null;
  const empty = dosesLeft < 1;
  return { remaining, unit: stock.unit || "unidades", perDose: stock.perDose, dosesLeft, daysLeft, empty, low: empty || (daysLeft !== null && daysLeft <= STOCK_LOW_DAYS) };
}

// Novo estoque depois de repor `added` (o que resta hoje + o que chegou), contando a partir de agora.
export function restock(reminder, logs, added, now = Date.now()) {
  const status = stockStatus(reminder, logs);
  if (!status) return null;
  return { ...reminder.stock, amount: round(status.remaining + parseAmount(added)), setAt: now };
}

// "Restam 20 cápsulas · cerca de 20 dias", "Acabou", "Restam 2 g · menos de 1 dose".
export function stockText(status) {
  if (!status) return "";
  if (status.empty) return status.remaining > 0 ? `Restam ${fmt(status.remaining)} ${status.unit} · menos de 1 dose` : "Estoque acabou";
  const days = status.daysLeft === null ? "" : status.daysLeft === 0 ? " · acaba hoje" : ` · cerca de ${status.daysLeft} ${status.daysLeft === 1 ? "dia" : "dias"}`;
  return `Restam ${fmt(status.remaining)} ${status.unit}${days}`;
}

const fmt = (value) => String(value).replace(".", ",");
