// Minúsculas e sem acento, para busca.
export const normalize = (value) => String(value ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function matches(text, query) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const haystack = normalize(text);
  return words.every((word) => haystack.includes(word));
}

// Quantas letras é preciso trocar, pôr ou tirar para ir de `a` a `b`.
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// Palavra conhecida mais parecida, com até 1 erro (4 a 7 letras) ou 2 (8 ou mais). Palavra curta não é corrigida.
export function closestWord(word, known) {
  if (word.length < 4) return null;
  const limit = word.length < 8 ? 1 : 2;
  let best = null;
  let bestDistance = limit + 1;
  for (const other of known) {
    if (Math.abs(other.length - word.length) > limit) continue;
    const d = distance(word, other);
    if (d < bestDistance) { best = other; bestDistance = d; }
  }
  return best;
}
