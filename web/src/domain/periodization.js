// Periodização: mesociclos de 4 a 8 semanas (a última é deload) para uma ficha, com alvos por semana.
//
// API (detalhes e exemplos em web/docs-domain.md):
//   validateMesocycleOptions(opções)                 -> { valid, errors }
//   generateMesocycle(ficha, opções)                 -> mesociclo (registro da store `mesocycles`)
//   weekTargets(meso, semana?, dia?)                 -> alvos por exercício da semana
//   applyWeek(ficha, meso, { week, day })            -> CÓPIA da ficha com os alvos (a original não muda)
//   advanceWeek(meso, { now }) / previousWeek(meso) / setWeek(meso, n)
//   detectWeek(meso, sessions, { now })              -> { week, nextDay, completedWeeks, finished, ... }
//   describeWeek(meso, semana)                       -> texto curto em português
//
// Premissas:
// - % de carga sai da fórmula de Epley usada no app (records.js): para fazer `repsMax` repetições deixando
//   `rir` no tanque, carga = 1RM ÷ (1 + (repsMax + rir) ÷ 30). RPE = 10 − RIR.
// - 1RM de referência de cada exercício = melhor 1RM estimado nas sessões dos últimos `lookbackDays` (90);
//   sem histórico, usa a carga × reps da própria ficha; sem nada disso, o alvo sai sem carga (só reps/RPE).
// - Linear: reps caem de 12 para 6 e o RIR de 3 para 1 ao longo das semanas de treino.
// - Ondulatório diário: toda semana alterna Força (4–6), Hipertrofia (8–10) e Resistência (12–15) por
//   sessão; o RIR cai de 3 para 1 ao longo das semanas.
// - Em blocos: Acumulação (10–12, +1 série, RIR 3→2), Intensificação (6–8, RIR 2→1) e Realização (3–5,
//   −1 série, RIR 1). Metade das semanas de treino (arredondando para cima) é acumulação; o resto divide-se
//   entre intensificação e realização (realização tem 2 semanas a partir de 6 semanas de treino).
// - Deload (última semana): metade das séries (mínimo 1), 8–10 reps a ~60% do 1RM (RPE ~5).
// - Exercícios isolados (mechanic "isolation" no catálogo) não descem de 8 repetições.
// - Cargas arredondadas ao incremento do equipamento: halteres 2 kg, kettlebell 4 kg, demais 2,5 kg;
//   exercício de peso corporal fica sem carga.
// - A semana é detectada por semanas de calendário (segunda a domingo, contando de startDate) que tiveram
//   pelo menos uma sessão desta ficha. Semana sem treino (férias) não avança o mesociclo.
// - Rotina inteira (0.7): generateMesocycle(rotina, { plans }) periodiza todas as fichas da rotina juntas.
//   O registro leva `programId`, `planIds` e cada exercício leva o `planId` da sua ficha; `planId` fica null.
//   As fichas avançam de semana e entram no deload juntas (qualquer treino de qualquer ficha da rotina conta
//   para a semana), e no ondulatório o dia conta pelos treinos da rotina na semana (A = Força, B = Hipertrofia,
//   C = Resistência, D = Força...). Use mesoPart(meso, fichaId) para ter o "mesociclo da ficha" e passar a
//   weekTargets/applyWeek.
import { e1rm } from "./records.js";
import { addDays, diffDays, isValidDate, localDateOf, localEpoch, mondayOf } from "./calendar.js";
import { resolvePlan } from "./programs.js";

export const MESO_MODELS = { linear: "Linear", undulating: "Ondulatório diário", block: "Em blocos" };
export const MESO_LIMITS = { minWeeks: 4, maxWeeks: 8 };
export const PHASE_NAMES = { progressao: "Progressão", ondulatorio: "Ondulatório", acumulacao: "Acumulação", intensificacao: "Intensificação", realizacao: "Realização", deload: "Deload" };
const ISOLATION_MIN_REPS = 8;
const DAY_MS = 86_400_000;

const copy = (value) => JSON.parse(JSON.stringify(value));
const round = (value, digits = 3) => Math.round(value * 10 ** digits) / 10 ** digits;
const sessionTime = (session) => session.ended ?? session.started ?? 0;

// Fração do 1RM para `reps` repetições com `rir` repetições de reserva (Epley invertida).
export const loadPct = (reps, rir) => round(1 / (1 + (reps + rir) / 30));

function day(label, repsMin, repsMax, rir, setsDelta = 0) {
  return { label, repsMin, repsMax, rir, rpe: 10 - rir, pct: loadPct(repsMax, rir), setsDelta };
}

// Posição da semana dentro da fase, de 0 (início) a 1 (fim). Fase de uma semana só fica no início.
const progress = (k, total) => (total <= 1 ? 0 : k / (total - 1));

// Deload: carga fixa em ~60% do 1RM (mais leve que qualquer semana de treino), RPE ~5.
export const DELOAD = { repsMin: 8, repsMax: 10, rir: 5, rpe: 5, pct: 0.6 };
function deloadWeek(week) {
  return { week, phase: "deload", label: PHASE_NAMES.deload, deload: true, days: [{ label: "Deload", ...DELOAD, setsDelta: 0 }] };
}

function linearWeeks(training) {
  return Array.from({ length: training }, (_, k) => {
    const t = progress(k, training);
    const repsMax = Math.round(12 - 6 * t);
    return { week: k + 1, phase: "progressao", label: PHASE_NAMES.progressao, deload: false, days: [day(`${repsMax - 2}–${repsMax}`, repsMax - 2, repsMax, Math.round(3 - 2 * t))] };
  });
}

function undulatingWeeks(training) {
  return Array.from({ length: training }, (_, k) => {
    const rir = Math.round(3 - 2 * progress(k, training));
    return { week: k + 1, phase: "ondulatorio", label: PHASE_NAMES.ondulatorio, deload: false, days: [day("Força", 4, 6, rir), day("Hipertrofia", 8, 10, rir), day("Resistência", 12, 15, rir)] };
  });
}

export function blockPhases(training) {
  const realization = training >= 6 ? 2 : 1;
  const rest = training - realization;
  const intensification = Math.max(1, Math.floor(rest / 2));
  const accumulation = Math.max(0, rest - intensification);
  return { accumulation, intensification, realization };
}

function blockWeeks(training) {
  const { accumulation, intensification, realization } = blockPhases(training);
  const out = [];
  const push = (phase, k, total, build) => out.push({ week: out.length + 1, phase, label: PHASE_NAMES[phase], deload: false, days: [build(progress(k, total))] });
  for (let k = 0; k < accumulation; k++) push("acumulacao", k, accumulation, (t) => day("Acumulação", 10, 12, Math.round(3 - t), 1));
  for (let k = 0; k < intensification; k++) push("intensificacao", k, intensification, (t) => day("Intensificação", 6, 8, Math.round(2 - t)));
  for (let k = 0; k < realization; k++) push("realizacao", k, realization, () => day("Realização", 3, 5, 1, -1));
  return out;
}

export function buildWeekPlan(model, weeks) {
  const training = weeks - 1;
  const list = model === "undulating" ? undulatingWeeks(training) : model === "block" ? blockWeeks(training) : linearWeeks(training);
  return [...list, deloadWeek(weeks)];
}

export function validateMesocycleOptions({ model = "linear", weeks = 5, startDate } = {}) {
  const errors = {};
  if (!Object.hasOwn(MESO_MODELS, model)) errors.model = "Escolha linear, ondulatório ou em blocos.";
  if (!Number.isInteger(weeks) || weeks < MESO_LIMITS.minWeeks || weeks > MESO_LIMITS.maxWeeks) errors.weeks = `Escolha de ${MESO_LIMITS.minWeeks} a ${MESO_LIMITS.maxWeeks} semanas (a última é de deload).`;
  if (startDate !== undefined && !isValidDate(startDate)) errors.startDate = "Data de início inválida.";
  return { valid: !Object.keys(errors).length, errors };
}

function roundStep(exercise) {
  if (exercise?.equipment === "dumbbell") return 2;
  if (exercise?.equipment === "kettlebells") return 4;
  return 2.5;
}

// Melhor 1RM estimado do exercício nas sessões desde `since` (séries de trabalho).
export function recentBest1rm(sessions, exerciseId, since = -Infinity) {
  let best = 0;
  for (const session of sessions || []) {
    if (sessionTime(session) < since) continue;
    for (const record of session.records || []) {
      if (record.id !== exerciseId) continue;
      for (const set of record.sets || []) {
        if (set.kind === "warmup") continue;
        best = Math.max(best, e1rm(Number(set.weight) || 0, Number(set.reps) || 0));
      }
    }
  }
  return best > 0 ? round(best, 1) : null;
}

function exerciseBases(plan, { mine, since, lookup }) {
  return plan.exercises.map((item) => {
    const exercise = lookup?.(item.id);
    const fromHistory = recentBest1rm(mine, item.id, since);
    const fromPlan = Number(item.weight) > 0 && Number(item.reps) > 0 ? round(e1rm(Number(item.weight), Number(item.reps)), 1) : null;
    const bodyweight = exercise?.equipment === "body only";
    return {
      exerciseId: item.id,
      baseSets: Math.max(1, Number(item.sets) || 3),
      base1rm: bodyweight ? null : fromHistory ?? fromPlan,
      source: bodyweight ? null : fromHistory ? "histórico" : fromPlan ? "ficha" : null,
      isolation: exercise?.mechanic === "isolation",
      roundTo: roundStep(exercise)
    };
  });
}

export const isProgramMeso = (meso) => Boolean(meso?.programId && Array.isArray(meso.planIds));

// Fichas de uma rotina, sem repetir e sem etapas vazias, na ordem das etapas.
export function programPlans(program, plans, profileId) {
  const out = [];
  for (const slot of program?.slots || []) {
    const plan = resolvePlan(plans || [], slot, profileId || program.profileId);
    if (plan && !out.some((p) => p.id === plan.id)) out.push(plan);
  }
  return out;
}

// Cria o mesociclo da ficha (ou da rotina inteira, se receber uma rotina com `slots` e `plans` nas opções).
// Lança Error com mensagem em português se as opções forem inválidas.
// opções: { model, weeks, sessions, profileId, startDate, now, useRpe, lookbackDays, lookup, id, plans }
export function generateMesocycle(plan, { model = "linear", weeks = 5, sessions = [], profileId, startDate, now = Date.now(), useRpe = true, lookbackDays = 90, lookup, id, plans } = {}) {
  const check = validateMesocycleOptions({ model, weeks, startDate });
  if (!check.valid) throw new Error(Object.values(check.errors)[0]);
  const isProgram = Array.isArray(plan?.slots);
  const owner = profileId || plan?.profileId;
  const parts = isProgram ? programPlans(plan, plans, owner).filter((p) => p.exercises?.length) : [plan];
  if (isProgram && !parts.length) throw new Error("As fichas da rotina não têm exercícios.");
  if (!isProgram && !plan?.exercises?.length) throw new Error("A ficha não tem exercícios.");
  const since = now - lookbackDays * DAY_MS;
  const mine = (sessions || []).filter((s) => !owner || (s.profileId || "personal") === owner);
  const exercises = isProgram
    ? parts.flatMap((part) => exerciseBases(part, { mine, since, lookup }).map((e) => ({ ...e, planId: part.id })))
    : exerciseBases(plan, { mine, since, lookup });
  const base = {
    id: id || `meso-${Number(now).toString(36)}`,
    profileId: owner,
    planId: isProgram ? null : plan.id,
    planName: plan.name,
    model,
    weeks,
    deloadWeek: weeks,
    startDate: startDate || mondayOf(localDateOf(now)),
    currentWeek: 1,
    status: "active",
    useRpe: Boolean(useRpe),
    createdAt: now,
    exercises,
    weekPlan: buildWeekPlan(model, weeks)
  };
  if (isProgram) Object.assign(base, { programId: plan.id, planIds: parts.map((p) => p.id), planNames: Object.fromEntries(parts.map((p) => [p.id, p.name])) });
  return base;
}

// O mesociclo de uma ficha: o próprio (mesociclo de ficha) ou o recorte da rotina com só os exercícios dela.
// O recorte mantém id, semana e weekPlan, então weekTargets/applyWeek/detectWeek funcionam igual.
export function mesoPart(meso, planId) {
  if (!isProgramMeso(meso)) return meso;
  if (!meso.planIds.includes(planId)) return null;
  return { ...meso, planId, planName: meso.planNames?.[planId] || meso.planName, exercises: meso.exercises.filter((e) => e.planId === planId) };
}

const weekOf = (meso, week) => meso.weekPlan[Math.min(Math.max(1, week), meso.weeks) - 1];

// Alvos de cada exercício na semana (e no dia, para o ondulatório: 0 = Força, 1 = Hipertrofia, 2 = Resistência).
export function weekTargets(meso, week = meso.currentWeek, dayIndex = 0) {
  const plan = weekOf(meso, week);
  const base = plan.days[Math.abs(dayIndex) % plan.days.length];
  return meso.exercises.map((exercise, index) => {
    let { repsMin, repsMax } = base;
    let pct = base.pct;
    if (exercise.isolation && repsMin < ISOLATION_MIN_REPS) {
      repsMin = ISOLATION_MIN_REPS;
      repsMax = Math.max(repsMax, ISOLATION_MIN_REPS + 4);
      pct = loadPct(repsMax, base.rir);
    }
    const sets = plan.deload ? Math.max(1, Math.round(exercise.baseSets * 0.5)) : Math.max(1, exercise.baseSets + (base.setsDelta || 0));
    const weight = exercise.base1rm ? Math.max(0, Math.round((exercise.base1rm * pct) / exercise.roundTo) * exercise.roundTo) : null;
    return {
      index, exerciseId: exercise.exerciseId, label: base.label, sets, repsMin, repsMax, reps: repsMax, pct,
      weight: weight === null ? null : round(weight, 2), rir: base.rir, rpe: meso.useRpe ? base.rpe : null, deload: plan.deload
    };
  });
}

// Cópia da ficha com a semana aplicada. A original não é alterada. A cópia tem id fixo por mesociclo
// (`<ficha>~<meso>`), então gravar a semana seguinte substitui a cópia anterior em vez de acumular fichas.
// Exercícios que não estão no mesociclo (adicionados depois) ficam como estão.
export function applyWeek(plan, meso, { week = meso.currentWeek, day = 0 } = {}) {
  const targets = weekTargets(meso, week, day);
  const used = new Set();
  const out = copy(plan);
  out.exercises = out.exercises.map((item, index) => {
    let target = targets[index]?.exerciseId === item.id && !used.has(index) ? targets[index] : null;
    if (!target) target = targets.find((t) => t.exerciseId === item.id && !used.has(t.index)) || null;
    if (!target) return item;
    used.add(target.index);
    const next = { ...item, sets: target.sets, reps: target.reps, target: { repsMin: target.repsMin, repsMax: target.repsMax, pct: target.pct, rir: target.rir, rpe: target.rpe } };
    if (target.weight !== null) next.weight = target.weight;
    return next;
  });
  const info = weekOf(meso, week);
  const dayLabel = info.days.length > 1 ? ` · ${info.days[Math.abs(day) % info.days.length].label}` : "";
  return {
    ...out,
    id: `${plan.id}~${meso.id}`,
    name: `${plan.name} · Sem. ${info.week}/${meso.weeks}${info.deload ? " (deload)" : dayLabel}`,
    sourcePlanId: plan.id,
    mesocycleId: meso.id,
    mesoWeek: info.week,
    mesoDay: info.days.length > 1 ? Math.abs(day) % info.days.length : 0,
    generated: true
  };
}

export const setWeek = (meso, week) => ({ ...meso, currentWeek: Math.min(meso.weeks, Math.max(1, Math.round(week))), status: "active" });
export const previousWeek = (meso) => setWeek(meso, meso.currentWeek - 1);
// Na última semana, avançar encerra o mesociclo (status "done").
export function advanceWeek(meso, { now = Date.now() } = {}) {
  if (meso.currentWeek >= meso.weeks) return { ...meso, status: "done", finishedAt: now };
  return setWeek(meso, meso.currentWeek + 1);
}

// A sessão é desta ficha? (id do mesociclo gravado pela UI, id da ficha, ou nome igual/da cópia aplicada)
// Na rotina inteira, qualquer ficha da rotina conta (pelo id ou pelo nome).
const belongs = (meso, session) => {
  if (session.mesocycleId === meso.id) return true;
  if (isProgramMeso(meso)) {
    if (meso.planIds.includes(session.planId) || meso.planIds.includes(session.sourcePlanId)) return true;
    const names = Object.values(meso.planNames || {});
    return names.some((name) => session.name === name || String(session.name || "").startsWith(`${name} · `));
  }
  return session.planId === meso.planId || session.sourcePlanId === meso.planId
    || session.name === meso.planName || String(session.name || "").startsWith(`${meso.planName} · `);
};

// Semana atual pelas sessões feitas desde startDate. week = semanas de calendário anteriores com treino + 1.
// nextDay = qual dia do ondulatório vem agora (sessões desta semana, em ciclo).
export function detectWeek(meso, sessions, { now = Date.now() } = {}) {
  const today = localDateOf(now);
  const start = meso.startDate;
  const startTime = localEpoch(start);
  const calendarWeek = Math.floor(diffDays(start, today) / 7) + 1;
  const weeksWithSessions = new Set();
  let sessionsThisWeek = 0;
  for (const session of sessions || []) {
    if (meso.profileId && (session.profileId || "personal") !== meso.profileId) continue;
    const time = sessionTime(session);
    if (time < startTime || time > now || !belongs(meso, session)) continue;
    const index = Math.floor(diffDays(start, localDateOf(time)) / 7) + 1;
    if (index === calendarWeek) sessionsThisWeek++;
    else weeksWithSessions.add(index);
  }
  const completedWeeks = weeksWithSessions.size;
  const info = weekOf(meso, completedWeeks + 1);
  return {
    week: Math.min(meso.weeks, completedWeeks + 1),
    completedWeeks,
    sessionsThisWeek,
    nextDay: sessionsThisWeek % info.days.length,
    calendarWeek,
    weekStart: addDays(start, (calendarWeek - 1) * 7),
    finished: completedWeeks >= meso.weeks
  };
}

const pctText = (pct) => `~${Math.round(pct * 100)}%`;

// "Semana 2 de 5 · Progressão · 8–10 reps a ~71% do 1RM (RPE 8)".
export function describeWeek(meso, week = meso.currentWeek) {
  const info = weekOf(meso, week);
  const head = `Semana ${info.week} de ${meso.weeks}`;
  if (info.deload) return `${head} · Deload: metade das séries e cargas leves para recuperar`;
  const rpe = (d) => (meso.useRpe ? ` (RPE ${d.rpe})` : "");
  if (info.days.length > 1) return `${head} · ${info.days.map((d) => `${d.label} ${d.repsMin}–${d.repsMax}`).join(" · ")}${rpe(info.days[0])}`;
  const d = info.days[0];
  return `${head} · ${info.label} · ${d.repsMin}–${d.repsMax} reps a ${pctText(d.pct)} do 1RM${rpe(d)}`;
}
