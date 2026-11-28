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
export const formatKg = (value) => `${one.format(value)} kg`;
export const num1 = (value) => one.format(value);
export const num2 = (value) => two.format(value);
export const num0 = (value) => zero.format(value);
export const plural = (n, one_, many) => `${zero.format(n)} ${n === 1 ? one_ : many}`;
