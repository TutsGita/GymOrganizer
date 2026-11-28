const two = (n) => String(n).padStart(2, "0");

// Data local no formato AAAA-MM-DD, igual ao app legado.
export function localDate(time) {
  const date = new Date(time);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export const DAY_MS = 24 * 60 * 60 * 1000;
