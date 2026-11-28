// Aceita "72,5", "72.5", " 72 " e devolve número, ou null se não for um número válido.
export function parseDecimal(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

const kgFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
export const formatKg = (value) => `${kgFormat.format(value)} kg`;
