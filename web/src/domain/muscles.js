// Regras puras do mapa muscular. Mesmos grupos e regiões do app legado (muscle-map.js).

export const MUSCLE_NAMES = {
  abdominals: "abdômen", abductors: "abdutores", adductors: "adutores",
  biceps: "bíceps", calves: "panturrilhas", chest: "peito", forearms: "antebraços",
  glutes: "glúteos", hamstrings: "posteriores da coxa", lats: "dorsais",
  "lower back": "lombar", "middle back": "costas", neck: "pescoço",
  quadriceps: "quadríceps", shoulders: "ombros", traps: "trapézio", triceps: "tríceps",
  obliques: "oblíquos", "hip flexors": "flexores do quadril", shins: "tibiais anteriores"
};

export const MUSCLE_SECTIONS = {
  Superiores: ["neck", "traps", "shoulders", "chest", "biceps", "triceps", "forearms", "lats", "middle back"],
  Core: ["abdominals", "obliques", "lower back"],
  Inferiores: ["glutes", "quadriceps", "hamstrings", "calves", "abductors", "adductors", "hip flexors", "shins"]
};

// Grupo muscular -> regiões da geometria do body-muscles.
export const REGION_GROUPS = {
  neck: /^(neck-|nape$)/, traps: /^traps-/, shoulders: /^(shoulder-|deltoid-rear-)/,
  chest: /^chest-/, biceps: /^biceps-/, triceps: /^triceps-/, forearms: /^forearm-/,
  lats: /^lats-/, "middle back": /^traps-(mid|lower)-/, "lower back": /^lower-back-/,
  abdominals: /^abs-/, obliques: /^obliques-/, glutes: /^gluteus-/, quadriceps: /^quads-/,
  hamstrings: /^hamstrings-/, calves: /^calves-/, abductors: /^gluteus-medius-/,
  adductors: /^adductors-/, "hip flexors": /^hip-flexor-/, shins: /^tibialis-anterior-/
};

// Recorte da miniatura: vista (0 frente, 1 costas) e a altura onde o músculo aparece.
const FOCUS = {
  trunk: { muscles: ["chest", "shoulders", "biceps", "forearms", "abdominals", "obliques", "neck"], view: 0, top: 12 },
  legs: { muscles: ["quadriceps", "adductors", "hip flexors", "shins"], view: 0, top: 42 },
  back: { muscles: ["lats", "middle back", "traps", "triceps", "lower back"], view: 1, top: 12 },
  rear: { muscles: ["glutes", "abductors", "hamstrings", "calves"], view: 1, top: 42 }
};

// O que a miniatura do exercício mostra quando não há foto nem desenho. null quando não se sabe o músculo.
export function muscleFocus(muscles = []) {
  const known = muscles.filter((muscle) => REGION_GROUPS[muscle]);
  const area = Object.values(FOCUS).find((item) => item.muscles.includes(known[0]));
  if (!area) return null;
  return { view: area.view, viewBox: `${area.view ? 37 : 0} ${area.top} 35 35`, isOn: (region) => known.some((muscle) => REGION_GROUPS[muscle].test(region)) };
}

const sessionTime = (session) => session.ended ?? session.started ?? 0;

// Soma as séries concluídas por grupo muscular nas sessões do perfil dentro do período.
// `lookup(id)` devolve o exercício do catálogo (para os músculos secundários); é opcional.
// Resultado: Map(grupo -> { primary, secondary }) em número de séries.
export function muscleTally(sessions, { profileId, since = -Infinity, until = Infinity, lookup } = {}) {
  const tally = new Map();
  const add = (muscle, role, sets) => {
    if (!tally.has(muscle)) tally.set(muscle, { primary: 0, secondary: 0 });
    tally.get(muscle)[role] += sets;
  };
  for (const session of sessions) {
    if (profileId && (session.profileId || "personal") !== profileId) continue;
    const time = sessionTime(session);
    if (time < since || time > until) continue;
    for (const record of session.records || []) {
      const done = Array.isArray(record.sets) ? record.sets.filter((set) => set.kind !== "warmup").length : 0;
      if (!done) continue;
      const exercise = lookup?.(record.id);
      const primary = new Set(record.primaryMuscles?.length ? record.primaryMuscles : exercise?.primaryMuscles || []);
      const secondary = new Set((exercise?.secondaryMuscles || []).filter((m) => !primary.has(m)));
      primary.forEach((m) => add(m, "primary", done));
      secondary.forEach((m) => add(m, "secondary", done));
    }
  }
  return tally;
}

// Intensidade 0 a 4 por grupo, relativa ao grupo mais treinado (séries principais contam inteiras,
// secundárias contam metade). Usado para colorir o mapa.
export function muscleLevels(tally) {
  const score = (count) => count.primary + count.secondary / 2;
  const max = Math.max(0, ...[...tally.values()].map(score));
  const levels = new Map();
  for (const [muscle, count] of tally) {
    const value = score(count);
    levels.set(muscle, value <= 0 || max <= 0 ? 0 : Math.max(1, Math.ceil((value / max) * 4)));
  }
  return levels;
}

// Nível de cada região do desenho: o maior nível entre os grupos que a cobrem.
export function regionLevel(regionId, levels) {
  let level = 0;
  for (const [muscle, value] of levels) if (REGION_GROUPS[muscle]?.test(regionId)) level = Math.max(level, value);
  return level;
}

export function rankMuscles(tally) {
  return [...tally].sort(([, a], [, b]) => b.primary - a.primary || b.secondary - a.secondary);
}
