const two = (n) => String(n).padStart(2, "0");

// Data local no formato AAAA-MM-DD, igual ao app legado.
export function localDate(time) {
  const date = new Date(time);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

export const fromKey = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
export const startOfDay = (time) => { const d = new Date(time); d.setHours(0, 0, 0, 0); return d.getTime(); };
// Segunda-feira 00:00 da semana do dia.
export const startOfWeek = (time) => { const d = new Date(startOfDay(time)); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };

export const shortDate = (time) => new Date(time).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "");
export const longDate = (time) => {
  const text = new Date(time).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return text[0].toUpperCase() + text.slice(1);
};
export const monthLabel = (time) => {
  const text = new Date(time).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return text[0].toUpperCase() + text.slice(1);
};

// "hoje", "ontem", "há 3 dias" até 6 dias; depois "21 nov".
export function relativeDay(time, now = Date.now()) {
  const days = Math.round((startOfDay(now) - startOfDay(time)) / DAY_MS);
  if (days === 0) return "hoje";
  if (days === 1) return "ontem";
  if (days > 1 && days < 7) return `há ${days} dias`;
  return shortDate(time);
}

// 75 -> "1:15"; 3725 -> "1:02:05".
export function clock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${two(m)}:${two(x)}` : `${m}:${two(x)}`;
}

export function duration(seconds) {
  const minutes = Math.round((seconds || 0) / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${two(minutes % 60)}`;
}
