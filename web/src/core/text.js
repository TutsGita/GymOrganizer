// Minúsculas e sem acento, para busca.
export const normalize = (value) => String(value ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function matches(text, query) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const haystack = normalize(text);
  return words.every((word) => haystack.includes(word));
}
