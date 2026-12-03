// Recuperação muscular estimada a partir dos treinos registrados. É uma ESTIMATIVA para orientar a escolha
// do treino, não um diagnóstico: sono, alimentação, idade, dor e histórico mudam muito a recuperação real.
//
// API (detalhes em web/docs-domain.md):
//   estimateRecovery(sessions, { now, lookup, profileId, muscles }) -> [{ muscle, name, recovery, state, ... }]
//   recoveryByMuscle(lista)                                        -> Map(músculo -> item)
//   recoveryState(percentual)                                      -> "fresca" | "recuperando" | "fadigada"
//
// Modelo (premissas):
// 1. Estímulo = séries de trabalho (sem aquecimento) de uma sessão. Cada série vale 1 para os músculos
//    primários e 0,5 para os secundários (secundários vêm do catálogo via `lookup(id)`; os primários vêm da
//    sessão e, se faltarem, do catálogo).
// 2. Intensidade da série: esforço relativo = 1RM estimado da série (Epley) ÷ melhor 1RM estimado do exercício
//    até aquela sessão. Fator = 0,4 + (esforço − 0,6) × 1,5, limitado a 0,4–1,0 (série no limite ≈ 1; série
//    leve ≈ 0,4). Sem carga/reps para calcular, fator 0,8. Série marcada "até a falha" vale 1. Série com carga
//    e 0 repetições é ignorada. Carga da sessão para o músculo = Σ (peso do papel × fator).
// 3. Janela base por tamanho do músculo: grandes 72 h (peito, costas, lombar, quadríceps, posteriores,
//    glúteos), médios 48 h (ombros, trapézio, adutores, abdutores, flexores do quadril), pequenos 36 h
//    (bíceps, tríceps), de recuperação rápida 24 h (antebraços, panturrilhas, abdômen, oblíquos, pescoço,
//    tibiais).
// 4. A janela escala com o volume: × (0,5 + 0,5 × carga ÷ 6), limitada a 0,5–1,5 (6 séries duras = janela base).
// 5. Fadiga inicial = carga ÷ 4, limitada a 0,2–1 (4 séries duras deixam o músculo em 0%). Ela cai em linha
//    reta até zero no fim da janela.
// 6. Sessões próximas acumulam: as fadigas se somam (máximo 1) e, se o músculo ainda tinha fadiga ao ser
//    treinado de novo, a janela do novo estímulo cresce × (1 + 0,5 × fadiga restante).
// 7. Recuperação = 100 × (1 − fadiga total), arredondada para baixo. Estados: "fresca" ≥ 90%, "recuperando" 50–89%, "fadigada" < 50%.
//    `readyAt` é quando chega a 90%. Sem estímulo nos últimos 8 dias = 100%.
import { e1rmLoose as e1rm } from "./records.js";
import { MUSCLE_NAMES } from "./muscles.js";

export const MUSCLE_SIZES = {
  chest: "grande", lats: "grande", "middle back": "grande", "lower back": "grande",
  quadriceps: "grande", hamstrings: "grande", glutes: "grande",
  shoulders: "médio", traps: "médio", adductors: "médio", abductors: "médio", "hip flexors": "médio",
  biceps: "pequeno", triceps: "pequeno",
  forearms: "rápido", calves: "rápido", abdominals: "rápido", obliques: "rápido", neck: "rápido", shins: "rápido"
};
export const BASE_WINDOW_HOURS = { grande: 72, "médio": 48, pequeno: 36, "rápido": 24 };

export const RECOVERY_MODEL = {
  primaryWeight: 1,
  secondaryWeight: 0.5,
  defaultIntensity: 0.8,
  minIntensity: 0.4,
  referenceSets: 6,     // carga que dá a janela base
  fullFatigueSets: 4,   // carga que zera a recuperação logo após o treino
  minFatigue: 0.2,
  windowScale: [0.5, 1.5],
  accumulation: 0.5,    // quanto a fadiga restante alonga a janela do estímulo seguinte
  lookbackHours: 192,   // 8 dias
  readyAt: 90,
  recoveringAt: 50
};

export const RECOVERY_STATES = { fresca: "Pronta para treinar", recuperando: "Recuperando", fadigada: "Fadigada" };

const HOUR = 3_600_000;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const sessionTime = (session) => session.ended ?? session.started ?? 0;

export function recoveryState(percent) {
  if (percent >= RECOVERY_MODEL.readyAt) return "fresca";
  if (percent >= RECOVERY_MODEL.recoveringAt) return "recuperando";
  return "fadigada";
}

export function intensityFactor(set, best) {
  if (set?.kind === "failure") return 1;
  const weight = Number(set?.weight) || 0;
  const reps = Number(set?.reps) || 0;
  if (weight <= 0 || reps <= 0 || !(best > 0)) return RECOVERY_MODEL.defaultIntensity;
  const effort = e1rm(weight, reps) / best;
  return clamp(RECOVERY_MODEL.minIntensity + (effort - 0.6) * 1.5, RECOVERY_MODEL.minIntensity, 1);
}

const countsAsSet = (set) => set && set.kind !== "warmup" && !((Number(set.weight) || 0) > 0 && (Number(set.reps) || 0) <= 0);

// Carga por músculo de cada sessão, em ordem de tempo: [{ time, load: Map(músculo -> carga) }].
export function sessionLoads(sessions, { lookup, profileId } = {}) {
  const ordered = [...(sessions || [])]
    .filter((s) => !profileId || (s.profileId || "personal") === profileId)
    .sort((a, b) => sessionTime(a) - sessionTime(b));
  const best = new Map();
  const out = [];
  for (const session of ordered) {
    // Melhor 1RM até esta sessão, incluindo ela.
    for (const record of session.records || []) {
      for (const set of record.sets || []) {
        if (!countsAsSet(set)) continue;
        const value = e1rm(Number(set.weight) || 0, Number(set.reps) || 0);
        if (value > (best.get(record.id) || 0)) best.set(record.id, value);
      }
    }
    const load = new Map();
    const add = (muscle, value) => load.set(muscle, (load.get(muscle) || 0) + value);
    for (const record of session.records || []) {
      const sets = (record.sets || []).filter(countsAsSet);
      if (!sets.length) continue;
      const effort = sets.reduce((sum, set) => sum + intensityFactor(set, best.get(record.id)), 0);
      const exercise = lookup?.(record.id);
      const primary = new Set(record.primaryMuscles?.length ? record.primaryMuscles : exercise?.primaryMuscles || []);
      const secondary = new Set((exercise?.secondaryMuscles || []).filter((m) => !primary.has(m)));
      primary.forEach((m) => add(m, effort * RECOVERY_MODEL.primaryWeight));
      secondary.forEach((m) => add(m, effort * RECOVERY_MODEL.secondaryWeight));
    }
    out.push({ time: sessionTime(session), sessionId: session.id, load });
  }
  return out;
}

// Estímulos de um músculo com janela e fadiga inicial já calculadas (acumulando os anteriores).
function stimuliFor(muscle, loads, now) {
  const m = RECOVERY_MODEL;
  const base = BASE_WINDOW_HOURS[MUSCLE_SIZES[muscle] || "médio"] * HOUR;
  const stimuli = [];
  for (const { time, load } of loads) {
    const amount = load.get(muscle) || 0;
    if (amount <= 0 || time > now || time < now - m.lookbackHours * HOUR) continue;
    const residual = Math.min(1, fatigueAt(stimuli, time));
    const scale = clamp(0.5 + 0.5 * (amount / m.referenceSets), m.windowScale[0], m.windowScale[1]);
    stimuli.push({ time, amount, window: base * scale * (1 + m.accumulation * residual), fatigue: clamp(amount / m.fullFatigueSets, m.minFatigue, 1) });
  }
  return stimuli;
}

function fatigueAt(stimuli, t) {
  let total = 0;
  for (const s of stimuli) {
    const elapsed = t - s.time;
    if (elapsed < 0 || elapsed >= s.window) continue;
    total += s.fatigue * (1 - elapsed / s.window);
  }
  return Math.min(1, total);
}

// Percentual inteiro, arredondado para baixo (89,6% ainda é "recuperando"); 1e-9 absorve erro de ponto flutuante.
const recoveryAt = (stimuli, t) => Math.floor(100 * (1 - fatigueAt(stimuli, t)) + 1e-9);

// Quando a recuperação chega a 90% (a fadiga só cai depois de `now`, então a busca binária vale).
function readyTime(stimuli, now) {
  if (recoveryAt(stimuli, now) >= RECOVERY_MODEL.readyAt) return null;
  let low = now;
  let high = Math.max(...stimuli.map((s) => s.time + s.window));
  for (let i = 0; i < 40 && high - low > 60_000; i++) {
    const mid = (low + high) / 2;
    if (recoveryAt(stimuli, mid) >= RECOVERY_MODEL.readyAt) high = mid; else low = mid;
  }
  // Primeiro minuto cheio em que já está pronto.
  const minute = Math.floor(high / 60_000) * 60_000;
  return recoveryAt(stimuli, minute) >= RECOVERY_MODEL.readyAt ? minute : minute + 60_000;
}

// Recuperação de cada grupo muscular (todos os grupos do mapa, ou `muscles`), da mais baixa para a mais alta.
// sessions: sessões no formato do histórico ({ started, ended, records: [{ id, primaryMuscles, sets }] }).
// lookup(id): exercício do catálogo (para músculos secundários); opcional.
export function estimateRecovery(sessions, { now = Date.now(), lookup, profileId, muscles = Object.keys(MUSCLE_NAMES) } = {}) {
  const loads = sessionLoads(sessions, { lookup, profileId });
  const out = muscles.map((muscle) => {
    const stimuli = stimuliFor(muscle, loads, now);
    const recovery = stimuli.length ? recoveryAt(stimuli, now) : 100;
    const last = [...loads].reverse().find(({ time, load }) => time <= now && (load.get(muscle) || 0) > 0);
    const readyAt = stimuli.length ? readyTime(stimuli, now) : null;
    return {
      muscle,
      name: MUSCLE_NAMES[muscle] || muscle,
      size: MUSCLE_SIZES[muscle] || "médio",
      recovery,
      state: recoveryState(recovery),
      hoursSince: last ? Math.round(((now - last.time) / HOUR) * 10) / 10 : null,
      lastAt: last ? last.time : null,
      readyAt,
      hoursToReady: readyAt ? Math.ceil((readyAt - now) / HOUR) : 0,
      recentLoad: Math.round(stimuli.reduce((sum, s) => sum + s.amount, 0) * 10) / 10
    };
  });
  return out.sort((a, b) => a.recovery - b.recovery || a.name.localeCompare(b.name));
}

export const recoveryByMuscle = (list) => new Map(list.map((item) => [item.muscle, item]));

// Músculos principais de uma ficha que ainda estão fadigados (< 50%), para avisar antes de começar.
// Principal = primário de algum exercício da ficha; ordem: mais séries planejadas primeiro.
// planFatigue(ficha, estimateRecovery(...), { lookup }) -> null | { muscles: [item da recuperação], text }
export function planFatigue(plan, recoveryList, { lookup, states = ["fadigada"] } = {}) {
  if (!plan?.exercises?.length || !recoveryList?.length) return null;
  const weight = new Map();
  for (const item of plan.exercises) {
    for (const muscle of lookup?.(item.id)?.primaryMuscles || []) weight.set(muscle, (weight.get(muscle) || 0) + (Number(item.sets) || 1));
  }
  const byMuscle = recoveryByMuscle(recoveryList);
  const tired = [...weight].sort((a, b) => b[1] - a[1])
    .map(([muscle]) => byMuscle.get(muscle))
    .filter((item) => item && states.includes(item.state));
  if (!tired.length) return null;
  const names = tired.slice(0, 3).map((item) => item.name);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0];
  return {
    muscles: tired,
    text: `${list[0].toUpperCase()}${list.slice(1)} ${tired.length > 1 ? "ainda estão fadigados" : "ainda está fadigado"}. Treine com cargas um pouco menores ou escolha outra ficha hoje.`
  };
}
