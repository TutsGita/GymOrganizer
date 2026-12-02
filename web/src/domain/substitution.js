// Substituição inteligente de exercício: alternativas do catálogo ranqueadas, com o motivo em uma frase.
//
// API (detalhes em web/docs-domain.md):
//   suggestSubstitutes(alvo, exercícios, opções) -> [{ id, exercise, score, reason, reasons, timesDone, pattern }]
//   movementPattern(exercício)                   -> "horizontal-push" | "squat" | ... | null
//   usageCounts(sessions)                        -> Map(id -> nº de sessões em que apareceu)
//
// `alvo` é o exercício (objeto do catálogo) ou o id; `exercícios` é a lista do catálogo já mesclada
// (catalog.allExercises(), que inclui os exercícios personalizados). Campos usados, como estão no catálogo:
// primaryMuscles, secondaryMuscles, equipment (barbell, dumbbell, cable, machine, "body only", ...),
// force (push/pull/static), mechanic (compound/isolation), level (beginner/intermediate/expert), category
// (strength, stretching, ...), name/originalName. Os itens do wger não têm force/mechanic/level: nesses casos
// o critério simplesmente não soma nem tira pontos.
//
// Regras:
// - Candidato precisa ter pelo menos um músculo primário em comum com o alvo (fora os músculos a poupar).
// - Fica de fora: o próprio exercício, equipamento indisponível, quem tem músculo a poupar como primário, e
//   alongamento/cardio/pliometria quando o alvo não é dessa categoria.
// - Pontos (SUBSTITUTION_SCORES): sobreposição dos primários (Jaccard × 40), dos secundários (× 12), mesmo
//   padrão de movimento +18 (padrão diferente −5), mesma força +5, mesma mecânica +6, mesmo equipamento +4,
//   equipamento desconhecido −4, mesmo nível +3 (vizinho +1, "expert" para iniciante −3), já feito pela pessoa
//   +15 (+1 por sessão, até +5), cada músculo a poupar entre os secundários −8.
// - Empate: quem a pessoa fez mais vezes, depois o nome.
import { MUSCLE_NAMES } from "./muscles.js";

export const EQUIPMENT_NAMES = {
  barbell: "barra", dumbbell: "halteres", cable: "polia", machine: "máquina", "body only": "peso corporal",
  kettlebells: "kettlebell", bands: "elásticos", "e-z curl bar": "barra W", "exercise ball": "bola",
  "medicine ball": "medicine ball", "foam roll": "rolo", other: "outro equipamento"
};

export const SUBSTITUTION_SCORES = {
  primary: 40, secondary: 12, samePattern: 18, otherPattern: -5, force: 5, mechanic: 6, sameEquipment: 4,
  unknownEquipment: -4, sameLevel: 3, nearLevel: 1, tooHard: -3, used: 15, usedPerSession: 1, usedMax: 5, sparedSecondary: -8
};

const NON_STRENGTH = new Set(["stretching", "cardio", "plyometrics"]);
const LEVELS = ["beginner", "intermediate", "expert"];

export const MOVEMENT_PATTERNS = {
  hinge: "dobradiça de quadril", lunge: "afundo", squat: "agachamento", "knee-extension": "extensão de joelho",
  "knee-flexion": "flexão de joelho", calf: "panturrilha", "vertical-pull": "puxada vertical",
  "horizontal-pull": "remada", "vertical-push": "empurrar para cima", "horizontal-push": "empurrar à frente",
  fly: "crucifixo", shrug: "encolhimento", core: "core", raise: "elevação", curl: "rosca", "triceps-extension": "extensão de cotovelo"
};

// Ordem importa: o primeiro que casar vence ("leg curl" antes de "curl", "upright row" antes de "row").
const PATTERN_RULES = [
  ["hinge", /deadlift|\bterra\b|good morning|stiff|romanian|\brdl\b|hip thrust|eleva[cç][aã]o p[eé]lvica|swing|pull[- ]?through|hyperextension|back extension|extens[aã]o lombar/],
  ["lunge", /lunge|afundo|split squat|b[uú]lgar|step[- ]?up|passada/],
  ["squat", /squat|agachamento|leg press|\bhack\b|goblet/],
  ["knee-extension", /leg extension|extensora/],
  ["knee-flexion", /leg curl|flexora|hamstring curl|nordic/],
  ["calf", /calf|panturrilha|g[eê]meos/],
  ["vertical-pull", /pulldown|pull[- ]?ups?\b|chin[- ]?ups?\b|puxada|barra fixa|lat pull/],
  ["raise", /upright\b.*\brow|remada alta/],
  ["horizontal-pull", /\brows?\b|remada/],
  ["vertical-push", /shoulder press|overhead press|military press|desenvolvimento|push press|arnold|handstand/],
  ["horizontal-push", /bench press|supino|push[- ]?ups?\b|pushups|flex[aã]o(?! de (quadril|punho|joelho|tronco))|chest press|\bdips?\b|paralela|floor press/],
  ["fly", /\bfly|flyes|crucifixo|crossover|pec deck|peck deck|voador/],
  ["shrug", /shrug|encolhimento/],
  ["core", /crunch|abdominal|sit[- ]?up|plank|prancha|leg raise|eleva[cç][aã]o de pernas|russian twist|ab roller|abdominais/],
  ["raise", /raise|eleva[cç][aã]o/],
  ["curl", /curl|rosca/],
  ["triceps-extension", /extension|tr[ií]ceps|pushdown|skull|kickback|franc[eê]s|testa/]
];

const normalize = (text) => String(text ?? "").toLowerCase();

// Padrão de movimento pelo nome (inglês e português). null se não reconhecer.
export function movementPattern(exercise) {
  if (!exercise) return null;
  const text = normalize([exercise.originalName, exercise.name, String(exercise.id || "").replace(/_/g, " ")].filter(Boolean).join(" | "));
  for (const [pattern, regex] of PATTERN_RULES) if (regex.test(text)) return pattern;
  return null;
}

// Em quantas sessões cada exercício apareceu (com pelo menos uma série).
export function usageCounts(sessions) {
  const counts = new Map();
  for (const session of sessions || []) {
    const ids = new Set((session.records || []).filter((r) => (r.sets || []).length).map((r) => r.id));
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let shared = 0;
  for (const item of a) if (b.has(item)) shared++;
  return shared / (a.size + b.size - shared);
}

const muscleName = (key) => MUSCLE_NAMES[key] || key;
const listPt = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`);
const knownEquipment = (value) => typeof value === "string" && value !== "" && value !== "other";

// Alternativas para `target`. opções: { sessions, unavailableEquipment, spareMuscles, limit = 8 }.
export function suggestSubstitutes(target, exercises, { sessions = [], unavailableEquipment = [], spareMuscles = [], limit = 8 } = {}) {
  const list = [...(exercises || [])];
  const base = typeof target === "string" ? list.find((item) => item.id === target) : target;
  if (!base) return [];
  const S = SUBSTITUTION_SCORES;
  const unavailable = new Set(unavailableEquipment);
  const spare = new Set(spareMuscles);
  const basePrimary = new Set(base.primaryMuscles || []);
  const wanted = new Set([...basePrimary].filter((m) => !spare.has(m)));
  if (!wanted.size) return [];
  const baseSecondary = new Set(base.secondaryMuscles || []);
  const basePattern = movementPattern(base);
  const baseLevel = LEVELS.indexOf(base.level);
  const usage = usageCounts(sessions);
  const out = [];

  for (const item of list) {
    if (!item || item.id === base.id) continue;
    const primary = new Set(item.primaryMuscles || []);
    if (![...primary].some((m) => wanted.has(m))) continue;
    if ([...primary].some((m) => spare.has(m))) continue;
    if (knownEquipment(item.equipment) && unavailable.has(item.equipment)) continue;
    if (NON_STRENGTH.has(item.category) && item.category !== base.category) continue;

    const secondary = new Set(item.secondaryMuscles || []);
    const pattern = movementPattern(item);
    const level = LEVELS.indexOf(item.level);
    const timesDone = usage.get(item.id) || 0;
    const samePrimary = jaccard(basePrimary, primary) === 1;
    let score = jaccard(basePrimary, primary) * S.primary + jaccard(baseSecondary, secondary) * S.secondary;
    const reasons = [samePrimary ? "same-muscle" : "shares-muscle"];
    if (basePattern && pattern) {
      score += pattern === basePattern ? S.samePattern : S.otherPattern;
      if (pattern === basePattern) reasons.push("same-pattern");
    }
    if (base.force && item.force && base.force === item.force) score += S.force;
    if (base.mechanic && item.mechanic && base.mechanic === item.mechanic) score += S.mechanic;
    if (!knownEquipment(item.equipment)) score += S.unknownEquipment;
    else if (item.equipment === base.equipment) { score += S.sameEquipment; reasons.push("same-equipment"); }
    if (baseLevel >= 0 && level >= 0) {
      if (level === baseLevel) score += S.sameLevel;
      else if (Math.abs(level - baseLevel) === 1) score += S.nearLevel;
      if (baseLevel === 0 && level === 2) score += S.tooHard;
    }
    if (timesDone) { score += S.used + Math.min(S.usedMax, timesDone * S.usedPerSession); reasons.push("done-before"); }
    const sparedHits = [...secondary].filter((m) => spare.has(m)).length;
    score += sparedHits * S.sparedSecondary;
    if (spare.size && !sparedHits) reasons.push("spares");

    out.push({ id: item.id, exercise: item, score: Math.round(score * 10) / 10, reasons, timesDone, pattern, reason: "" });
  }

  out.sort((a, b) => b.score - a.score || b.timesDone - a.timesDone || String(a.exercise.name).localeCompare(String(b.exercise.name)));
  const top = out.slice(0, Math.max(0, limit));
  for (const result of top) result.reason = reasonText(result, { base, basePrimary, unavailable, spare });
  return top;
}

// Frase curta: "Mesmo músculo, sem barra", "Também trabalha peito, com halteres, você já fez".
function reasonText(result, { base, basePrimary, unavailable, spare }) {
  const item = result.exercise;
  const parts = [];
  if (result.reasons.includes("same-muscle")) parts.push("mesmo músculo");
  else parts.push(`também trabalha ${listPt((item.primaryMuscles || []).filter((m) => basePrimary.has(m)).map(muscleName))}`);
  if (knownEquipment(base.equipment) && unavailable.has(base.equipment)) parts.push(`sem ${EQUIPMENT_NAMES[base.equipment] || base.equipment}`);
  else if (knownEquipment(item.equipment) && item.equipment !== base.equipment) parts.push(`com ${EQUIPMENT_NAMES[item.equipment] || item.equipment}`);
  if (result.reasons.includes("spares")) parts.push(`poupa ${listPt([...spare].map(muscleName))}`);
  if (result.timesDone) parts.push("você já fez");
  else if (result.reasons.includes("same-pattern") && parts.length < 3) parts.push("mesmo movimento");
  const text = parts.slice(0, 3).join(", ");
  return text[0].toUpperCase() + text.slice(1);
}
