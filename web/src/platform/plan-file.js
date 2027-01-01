// Arquivo de ficha compartilhada (.gymplan.json). O Android valida o mesmo formato em PlanFile.java; aqui
// a validação se repete (o navegador não tem o Android e a interface não confia em nada que venha de fora).
// { type: "gym-organizer-plan", format: 1, plans: [{ name, note?, exercises: [{ id, name?, sets, reps, repsMin?,
//   repsMax?, weight?, rest?, group?, note? }] }], program?: { name, mode: "sequence" | "weekly" } }
export const PLAN_FILE_TYPE = "gym-organizer-plan";
export const PLAN_FILE_FORMAT = 1;
export const PLAN_FILE_MAX = 256_000;
const MAX_PLANS = 14;
const MAX_EXERCISES = 60;
const EXERCISE_ID = /^[A-Za-z0-9_().,'+-]{1,160}$/;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const text = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");

class Invalid extends Error {}

function int(v, min, max) {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  if (typeof v !== "number" || !Number.isFinite(n) || n < min || n > max) throw new Invalid("A ficha tem um número fora do limite.");
  return Math.round(n);
}

function exercise(raw) {
  if (!isObject(raw) || typeof raw.id !== "string" || !EXERCISE_ID.test(raw.id)) throw new Invalid("A ficha tem um exercício sem identificação válida.");
  const out = { id: raw.id, sets: int(raw.sets, 1, 20) ?? 3, reps: int(raw.reps, 1, 200) ?? 10 };
  const name = text(raw.name, 80);
  if (name) out.name = name;
  const min = int(raw.repsMin, 1, 200), max = int(raw.repsMax, 1, 200);
  if (min !== undefined && max !== undefined && min <= max) { out.repsMin = min; out.repsMax = max; }
  if (raw.weight !== undefined && raw.weight !== null) {
    if (typeof raw.weight !== "number" || !Number.isFinite(raw.weight) || raw.weight < 0 || raw.weight > 1000) throw new Invalid("A ficha tem uma carga fora do limite.");
    out.weight = Math.round(raw.weight * 100) / 100;
  }
  const rest = int(raw.rest, 0, 900);
  if (rest !== undefined) out.rest = rest;
  if (typeof raw.group === "string" && /^[A-Z]$/.test(raw.group)) out.group = raw.group;
  const note = text(raw.note, 140);
  if (note) out.note = note;
  return out;
}

function plan(raw) {
  if (!isObject(raw)) throw new Invalid("O arquivo tem uma ficha inválida.");
  const name = text(raw.name, 80);
  if (!name) throw new Invalid("A ficha não tem nome.");
  if (!Array.isArray(raw.exercises) || !raw.exercises.length || raw.exercises.length > MAX_EXERCISES) throw new Invalid("A ficha precisa ter de 1 a 60 exercícios.");
  const out = { name, exercises: raw.exercises.map(exercise) };
  const note = text(raw.note, 500);
  if (note) out.note = note;
  return out;
}

// Texto ou objeto -> { file } limpo (só os campos esperados) ou { error } em português.
export function parsePlanFile(input) {
  try {
    if (typeof input === "string" && input.length > PLAN_FILE_MAX) throw new Invalid("O arquivo é grande demais para ser uma ficha.");
    let parsed;
    try { parsed = typeof input === "string" ? JSON.parse(input) : input; } catch { throw new Invalid("O arquivo não é um JSON válido."); }
    if (!isObject(parsed) || parsed.type !== PLAN_FILE_TYPE) throw new Invalid("O arquivo não é uma ficha do Gym Organizer.");
    if (!Number.isInteger(parsed.format) || parsed.format < 1) throw new Invalid("Formato de ficha desconhecido.");
    if (parsed.format > PLAN_FILE_FORMAT) throw new Invalid("A ficha foi criada por uma versão mais nova do app. Atualize o Gym Organizer.");
    if (!Array.isArray(parsed.plans) || !parsed.plans.length || parsed.plans.length > MAX_PLANS) throw new Invalid("O arquivo precisa ter de 1 a 14 fichas.");
    const file = { type: PLAN_FILE_TYPE, format: PLAN_FILE_FORMAT, plans: parsed.plans.map(plan) };
    if (isObject(parsed.program) && text(parsed.program.name, 80)) {
      file.program = { name: text(parsed.program.name, 80), mode: parsed.program.mode === "weekly" ? "weekly" : "sequence" };
    }
    return { file };
  } catch (error) {
    if (error instanceof Invalid) return { error: error.message };
    throw error;
  }
}

// Monta o arquivo a partir de fichas do app (uma ou várias). Campos que o formato não conhece ficam de fora.
export function buildPlanFile(plans, { nameOf, program } = {}) {
  const list = (Array.isArray(plans) ? plans : [plans]).filter(Boolean).slice(0, MAX_PLANS);
  const raw = {
    type: PLAN_FILE_TYPE, format: PLAN_FILE_FORMAT,
    plans: list.map((p) => ({
      name: p.name || "Ficha", note: p.note || undefined,
      exercises: (p.exercises || []).slice(0, MAX_EXERCISES).map((row) => {
        let name;
        try { name = nameOf?.(row.id); } catch { name = undefined; }
        // Valores do app ficam dentro dos limites do formato (o arquivo nunca sai inválido por uma carga exagerada).
        const num = (v, min, max) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? undefined : Math.min(max, Math.max(min, Number(v))));
        return {
          id: row.id, name, sets: num(row.sets, 1, 20), reps: num(row.reps, 1, 200), repsMin: num(row.repsMin, 1, 200), repsMax: num(row.repsMax, 1, 200),
          weight: num(row.weight, 0, 1000), rest: num(row.rest, 0, 900), group: row.group, note: row.note || undefined
        };
      })
    }))
  };
  if (program?.name) raw.program = { name: program.name, mode: program.mode };
  const { file, error } = parsePlanFile(JSON.parse(JSON.stringify(raw)));
  if (error) throw new Error(error);
  return file;
}

export function planFilename(name) {
  const base = String(name || "").replace(/[^\p{L}\p{N} ._-]/gu, " ").replace(/\s+/g, " ").replace(/\.{2,}/g, ".").trim().replace(/^\.+/, "").slice(0, 60).trim();
  return `${base || "Ficha"}.gymplan.json`;
}
