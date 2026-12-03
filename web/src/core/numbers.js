// Aceita "72,5", "72.5", " 72 " e devolve número, ou null se não for um número válido.
export function parseDecimal(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

const one = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const two = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const zero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
// Carga gravada em kg, exibida na unidade dos Ajustes (kg ou lb; ver setDisplayUnit abaixo).
export const formatKg = (value) => {
  const unit = getDisplayUnit();
  const shown = fromKg(Number(value) || 0, unit);
  return `${one.format(unit === "lb" ? Math.round(shown * 10) / 10 : shown)} ${unit}`;
};
export const num1 = (value) => one.format(value);
export const num2 = (value) => two.format(value);
export const num0 = (value) => zero.format(value);
export const plural = (n, one_, many) => `${zero.format(n)} ${n === 1 ? one_ : many}`;

// --- Unidade de carga (frente A1, 0.7) ---
// Tudo é gravado em kg; "lb" muda só a exibição e a entrada. O ajuste fica em settings.unit
// (leitura e gravação em features/workout/unit.js: currentUnit() e setUnit()).
export const KG_PER_LB = 0.45359237;
export const normalizeUnit = (unit) => (unit === "lb" ? "lb" : "kg");
// Unidade de exibição atual. features/workout/unit.js mantém em dia com settings.unit (sem importar a store aqui).
let displayUnit = "kg";
export function getDisplayUnit() { return displayUnit; }
export function setDisplayUnit(unit) { displayUnit = normalizeUnit(unit); }
// kg gravado -> número na unidade de exibição (null continua null).
export function fromKg(kg, unit = getDisplayUnit()) {
  if (kg === null || kg === undefined || kg === "") return null;
  const value = Number(kg);
  if (!Number.isFinite(value)) return null;
  return normalizeUnit(unit) === "lb" ? value / KG_PER_LB : value;
}
// Número digitado na unidade de exibição -> kg para gravar.
export function toKg(value, unit = getDisplayUnit()) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return normalizeUnit(unit) === "lb" ? Math.round(n * KG_PER_LB * 1000) / 1000 : Math.round(n * 100) / 100;
}
// Só o número, na unidade: kg com até 2 casas (61,25), lb com 1 (135,5).
export function loadNumber(kg, unit = getDisplayUnit()) {
  const value = fromKg(kg, unit);
  if (value === null) return "";
  return normalizeUnit(unit) === "lb" ? one.format(Math.round(value * 10) / 10) : two.format(value);
}
export const formatLoad = (kg, unit = getDisplayUnit()) => `${loadNumber(kg ?? 0, unit)} ${normalizeUnit(unit)}`;
