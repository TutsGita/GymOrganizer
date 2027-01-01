// CSV: leitura robusta (aspas, aspas dobradas, quebra de linha dentro de aspas, ";" ou ",", BOM, CRLF) e
// escrita no formato que o Excel em português abre direto (";" e vírgula decimal). Sem dependências.

// Escolhe o separador pela primeira linha fora de aspas: o que aparecer mais entre ";", "," e tab.
export function detectDelimiter(text) {
  const counts = { ";": 0, ",": 0, "\t": 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && ch in counts) counts[ch]++;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : ",";
}

// Texto -> lista de linhas (cada uma, lista de células em texto). Linhas totalmente vazias saem.
export function parseCsv(input, { delimiter } = {}) {
  const text = String(input ?? "").replace(/^﻿/, "");
  const sep = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [], cell = "", quoted = false, i = 0;
  const endCell = () => { row.push(cell); cell = ""; };
  const endRow = () => { endCell(); if (row.some((c) => c.trim() !== "")) rows.push(row); row = []; };
  while (i < text.length) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 2; continue; }
        quoted = false; i++; continue;
      }
      cell += ch; i++; continue;
    }
    if (ch === '"' && cell.trim() === "") { cell = ""; quoted = true; i++; continue; }
    if (ch === sep) { endCell(); i++; continue; }
    if (ch === "\r") { endRow(); i += text[i + 1] === "\n" ? 2 : 1; continue; }
    if (ch === "\n") { endRow(); i++; continue; }
    cell += ch; i++;
  }
  if (cell !== "" || row.length) endRow();
  return rows;
}

// Número em pt-BR ou en: "1.234,5", "1234,5", "1,234.5", "62.5", "80 kg". Vazio ou inválido -> null.
export function parseNumber(value) {
  let s = String(value ?? "").trim().replace(/\s|kg|lbs?|reps?/gi, "");
  if (!s) return null;
  const comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    // O separador que vem por último é o decimal.
    s = comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (comma >= 0) {
    s = s.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s) && s.split(".")[0] !== "0") {
    // "1.234" ou "12.345.678": ponto de milhar (pt-BR). "62.5" ou "0.750" continuam decimais.
    s = s.replace(/\./g, "");
  }
  if (!/^-?\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const MONTHS = {
  jan: 0, fev: 1, feb: 1, mar: 2, abr: 3, apr: 3, mai: 4, may: 4, jun: 5, jul: 6, ago: 7, aug: 7,
  set: 8, sep: 8, out: 9, oct: 9, nov: 10, dez: 11, dec: 11
};

// Data (e hora opcional) -> ms no fuso local, ou null. Aceita AAAA-MM-DD[ T]HH:MM[:SS], DD/MM/AAAA [HH:MM],
// DD.MM.AAAA, DD-MM-AAAA, DD/MM/AA e "5 Jan 2024, 18:00" / "5 de jan. de 2024".
export function parseDate(value) {
  const s = String(value ?? "").trim();
  if (!s) return null;
  let y, m, d, rest = "";
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/);
  if (match) { [, y, m, d, rest] = match; m -= 1; }
  else if ((match = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(.*)$/))) {
    [, d, m, y, rest] = match; m -= 1;
    if (String(y).length === 2) y = 2000 + Number(y);
  } else if ((match = s.match(/^(\d{1,2})\s+(?:de\s+)?([A-Za-zçÇ]{3})[a-zç.]*\s+(?:de\s+)?(\d{4})(.*)$/i))) {
    const month = MONTHS[match[2].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")];
    if (month === undefined) return null;
    [, d, , y, rest] = match; m = month;
  } else return null;
  y = Number(y); m = Number(m); d = Number(d);
  const time = String(rest).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  const h = time ? Number(time[1]) : 12, min = time ? Number(time[2]) : 0, sec = time?.[3] ? Number(time[3]) : 0;
  const date = new Date(y, m, d, h, min, sec, 0);
  if (date.getFullYear() !== y || date.getMonth() !== m || date.getDate() !== d || h > 23 || min > 59) return null;
  if (y < 1990 || y > 2100) return null;
  return date.getTime();
}

// Uma célula para CSV: aspas quando tem separador, aspas ou quebra de linha. Fórmulas (=,+,-,@ no início)
// ganham um apóstrofo para o Excel não executar texto vindo de nota.
export function csvCell(value, sep = ";") {
  if (value === undefined || value === null) return "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
  return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows, sep = ";") {
  return rows.map((row) => row.map((cell) => csvCell(cell, sep)).join(sep)).join("\r\n") + "\r\n";
}

// Número para CSV pt-BR: vírgula decimal, sem milhar.
export const csvNumber = (n) => (n === undefined || n === null || n === "" || !Number.isFinite(Number(n)) ? "" : String(Number(n)).replace(".", ","));

// --- Sessões <-> linhas ---

export const EXPORT_HEADER = ["data", "treino", "exercício", "série", "kg", "reps", "RPE", "nota"];

const two = (v) => String(v).padStart(2, "0");
export function csvDateTime(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// Uma linha por série feita: data, treino, exercício, número da série, kg, reps, RPE e nota.
export function sessionsToRows(sessions, { nameOf } = {}) {
  const rows = [EXPORT_HEADER];
  const sorted = [...(sessions || [])].sort((a, b) => (a.started ?? 0) - (b.started ?? 0));
  for (const session of sorted) {
    for (const record of session.records || []) {
      let name = record.name;
      if (!name && nameOf) { try { name = nameOf(record.id); } catch { name = record.id; } }
      (record.sets || []).forEach((set, index) => {
        rows.push([
          csvDateTime(session.started), session.name || "", name || record.id || "", set.number ?? index + 1,
          csvNumber(set.weight), csvNumber(set.reps), csvNumber(set.rpe), set.note || ""
        ]);
      });
    }
  }
  return rows;
}

// Campos que a importação entende e os nomes de coluna que os identificam (pt, en e apps comuns).
export const IMPORT_FIELDS = [
  ["date", "Data", ["data", "date", "start_time", "start time", "dia", "datetime", "data e hora"]],
  ["workout", "Treino", ["treino", "workout", "workout name", "title", "ficha", "sessao", "sessão", "rotina"]],
  ["exercise", "Exercício", ["exercicio", "exercício", "exercise", "exercise name", "exercise_title", "movimento"]],
  ["set", "Série", ["serie", "série", "set", "set order", "set_index", "set number", "n"]],
  ["weight", "Carga", ["kg", "peso", "carga", "weight", "weight_kg", "weight (kg)", "lbs", "weight_lbs", "weight (lbs)"]],
  ["reps", "Repetições", ["reps", "repetições", "repeticoes", "repetitions", "rep"]],
  ["rpe", "RPE", ["rpe"]],
  ["note", "Nota", ["nota", "notas", "note", "notes", "observação", "observacao", "comentário"]]
];

const plain = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

// Cabeçalho -> { campo: índice da coluna } pelo nome. Colunas não reconhecidas ficam de fora.
export function guessMapping(header) {
  const names = header.map(plain);
  const mapping = {};
  for (const [field, , aliases] of IMPORT_FIELDS) {
    const index = names.findIndex((name, i) => aliases.map(plain).includes(name) && !Object.values(mapping).includes(i));
    if (index >= 0) mapping[field] = index;
  }
  return mapping;
}

// true se a coluna de carga parece estar em libras (o nome diz lb).
export const looksLikePounds = (header, mapping) => mapping.weight !== undefined && /lb/i.test(String(header[mapping.weight] ?? ""));

// Linhas de dados + mapeamento -> séries válidas e contagem do que foi ignorado.
// Cada série: { started, workout, exercise, set, weight (kg), reps, rpe?, note? }.
export function rowsToSets(rows, mapping, { pounds = false } = {}) {
  const sets = [];
  let skipped = 0;
  const at = (row, field) => (mapping[field] === undefined ? "" : row[mapping[field]] ?? "");
  for (const row of rows) {
    const started = parseDate(at(row, "date"));
    const exercise = String(at(row, "exercise")).trim().slice(0, 80);
    const reps = parseNumber(at(row, "reps"));
    let weight = parseNumber(at(row, "weight")) ?? 0;
    if (pounds) weight = Math.round(weight * 0.45359237 * 100) / 100;
    if (!started || !exercise || reps === null || reps < 0 || reps > 1000 || weight < 0 || weight > 2000) { skipped++; continue; }
    const entry = { started, workout: String(at(row, "workout")).trim().slice(0, 80) || "Treino importado", exercise, set: parseNumber(at(row, "set")), weight, reps: Math.round(reps) };
    const rpe = parseNumber(at(row, "rpe"));
    if (rpe !== null && rpe >= 6 && rpe <= 10) entry.rpe = Math.round(rpe * 2) / 2;
    const note = String(at(row, "note")).trim().slice(0, 140);
    if (note) entry.note = note;
    sets.push(entry);
  }
  return { sets, skipped };
}

// Séries -> sessões no formato do app ({ name, started, records: [{ name, sets }] }), agrupadas por dia + treino.
// Sessões só com data (sem hora) recebem meio-dia; as que vêm com hora ficam com ela.
export function groupSessions(sets) {
  const sessions = new Map();
  for (const entry of sets) {
    const day = new Date(entry.started); day.setHours(0, 0, 0, 0);
    const key = `${day.getTime()}|${entry.workout}`;
    if (!sessions.has(key)) sessions.set(key, { name: entry.workout, started: entry.started, records: new Map() });
    const session = sessions.get(key);
    session.started = Math.min(session.started, entry.started);
    if (!session.records.has(entry.exercise)) session.records.set(entry.exercise, []);
    session.records.get(entry.exercise).push(entry);
  }
  return [...sessions.values()].map((s) => ({
    name: s.name, started: s.started,
    records: [...s.records.entries()].map(([name, list]) => ({ name, sets: list }))
  })).sort((a, b) => a.started - b.started);
}

// Similaridade de nomes (0 a 1): coeficiente de Dice sobre pares de letras, sem acento e caixa.
export function similarity(a, b) {
  const pairs = (s) => {
    const t = plain(s).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    const out = new Map();
    for (let i = 0; i < t.length - 1; i++) { const p = t.slice(i, i + 2); out.set(p, (out.get(p) || 0) + 1); }
    return { out, size: Math.max(0, t.length - 1) };
  };
  const x = pairs(a), y = pairs(b);
  if (!x.size || !y.size) return plain(a) === plain(b) ? 1 : 0;
  let hits = 0;
  for (const [p, n] of x.out) hits += Math.min(n, y.out.get(p) || 0);
  return (2 * hits) / (x.size + y.size);
}

// Melhores candidatos do catálogo para um nome: [{ id, name, score }] em ordem.
export function suggestExercises(name, catalog, { limit = 5 } = {}) {
  return catalog
    .map((item) => ({ id: item.id, name: item.name, score: Math.max(similarity(name, item.name), ...(item.aliases || []).map((a) => similarity(name, a))) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
