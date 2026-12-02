// Treino em andamento. O formato é o mesmo do app legado (plan, checked, log), com `kind` em cada série,
// para que a interface antiga continue abrindo um treino iniciado na nova.
import { exerciseTimeline, recordsBroken, sessionSetCount } from "./records.js";

const copy = (value) => JSON.parse(JSON.stringify(value));
export const SET_KINDS = { normal: "", warmup: "A", drop: "D", failure: "F" };
export const SET_KIND_NAMES = { normal: "Normal", warmup: "Aquecimento", drop: "Drop set", failure: "Até a falha" };

const num = (value) => (value === null || value === undefined || value === "" ? null : Number(value));

export function startWorkout(plan, { profileId, program = null, rest = 90, now = Date.now() }) {
  const exercises = copy(plan?.exercises || []).map((item) => ({ ...item, sets: Math.max(1, Number(item.sets) || 1) }));
  return {
    key: "current",
    plan: { id: plan?.id ?? null, name: plan?.name || "Treino livre", note: plan?.note || "", exercises },
    profileId, program, mode: "guided", rest: Number(rest) || 0,
    started: now, restUntil: 0, restTotal: 0,
    checked: exercises.map((item) => Array(item.sets).fill(false)),
    log: exercises.map(() => ({ method: "normal", note: "", sets: [] }))
  };
}

// Garante que log[i].sets tenha uma entrada por série (o legado só cria quando a pessoa edita).
export function normalizeActive(active) {
  const next = copy(active);
  next.log ??= [];
  next.plan.exercises.forEach((item, index) => {
    next.checked[index] ??= Array(item.sets).fill(false);
    const log = next.log[index] ??= { method: "normal", note: "", sets: [] };
    log.sets ??= [];
    for (let set = 0; set < next.checked[index].length; set++) {
      log.sets[set] ??= { weight: null, reps: null };
    }
    log.sets.length = next.checked[index].length;
    item.sets = next.checked[index].length;
  });
  return next;
}

// Séries da última sessão do perfil com esse exercício, para a coluna "Anterior".
export function previousSets(sessions, exerciseId) {
  const timeline = exerciseTimeline(sessions, exerciseId);
  const last = timeline.at(-1);
  if (!last) return [];
  return (last.session.records || []).filter((r) => r.id === exerciseId).flatMap((r) => r.sets || []);
}

// O que aparece como sugestão numa série: o mesmo número de série da última vez, senão a carga da ficha.
export function suggestion(active, index, set, previous) {
  const before = previous[set] || previous.at(-1);
  if (before) return { weight: num(before.weight), reps: num(before.reps) };
  const planned = active.plan.exercises[index];
  return { weight: num(planned?.weight), reps: num(planned?.reps) };
}

export function toggleSet(active, index, set, previous, now = Date.now()) {
  const next = copy(active);
  const done = !next.checked[index][set];
  const entry = next.log[index].sets[set];
  if (done) {
    const hint = suggestion(next, index, set, previous);
    if (entry.weight === null || entry.weight === undefined) entry.weight = hint.weight ?? 0;
    if (entry.reps === null || entry.reps === undefined) entry.reps = hint.reps ?? 0;
  }
  next.checked[index][set] = done;
  const remaining = next.checked.flat().some((value) => !value);
  if (done && next.rest > 0 && remaining && entry.kind !== "warmup") {
    next.restUntil = now + next.rest * 1000;
    next.restTotal = next.rest;
  } else if (!done) {
    next.restUntil = 0;
  }
  return next;
}

export function updateSet(active, index, set, patch) {
  const next = copy(active);
  Object.assign(next.log[index].sets[set], patch);
  if (patch.kind === "normal") delete next.log[index].sets[set].kind;
  return next;
}

export function addSet(active, index) {
  const next = copy(active);
  const last = next.log[index].sets.at(-1);
  next.checked[index].push(false);
  next.log[index].sets.push({ weight: last?.weight ?? null, reps: last?.reps ?? null });
  next.plan.exercises[index].sets = next.checked[index].length;
  return next;
}

export function removeSet(active, index, set) {
  const next = copy(active);
  next.checked[index].splice(set, 1);
  next.log[index].sets.splice(set, 1);
  next.plan.exercises[index].sets = next.checked[index].length;
  if (!next.checked[index].length) return removeExercise(next, index);
  return next;
}

export function addExercise(active, exerciseId, { sets = 3, reps = 10, weight = 0 } = {}) {
  const next = copy(active);
  next.plan.exercises.push({ id: exerciseId, sets, reps, weight });
  next.checked.push(Array(sets).fill(false));
  next.log.push({ method: "normal", note: "", sets: Array.from({ length: sets }, () => ({ weight: null, reps: null })) });
  return next;
}

export function removeExercise(active, index) {
  const next = copy(active);
  next.plan.exercises.splice(index, 1);
  next.checked.splice(index, 1);
  next.log.splice(index, 1);
  return next;
}

export function moveExercise(active, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= active.plan.exercises.length) return active;
  const next = copy(active);
  for (const list of [next.plan.exercises, next.checked, next.log]) {
    const [item] = list.splice(index, 1);
    list.splice(target, 0, item);
  }
  return next;
}

export function replaceExercise(active, index, exerciseId) {
  const next = copy(active);
  next.plan.exercises[index] = { ...next.plan.exercises[index], id: exerciseId };
  next.log[index].sets.forEach((set) => { set.weight = null; set.reps = null; });
  next.checked[index] = next.checked[index].map(() => false);
  return next;
}

export function workoutStats(active) {
  let done = 0, total = 0, volume = 0;
  active.checked.forEach((row, index) => row.forEach((checked, set) => {
    total++;
    if (!checked) return;
    done++;
    const entry = active.log[index].sets[set];
    if (entry.kind !== "warmup") volume += Number(entry.weight || 0) * Number(entry.reps || 0);
  }));
  return { done, total, volume };
}

// Converte o treino em andamento numa sessão do histórico, no formato do app legado.
export function finishWorkout(active, { id, nameOf, musclesOf, note = "", now = Date.now() }) {
  const records = active.plan.exercises.map((item, index) => ({
    id: item.id,
    name: nameOf(item.id),
    method: active.log[index]?.method || "normal",
    note: active.log[index]?.note || "",
    primaryMuscles: musclesOf(item.id),
    sets: active.checked[index].flatMap((done, set) => {
      if (!done) return [];
      const entry = active.log[index].sets[set];
      const out = { number: set + 1, weight: Number(entry.weight || 0), reps: Number(entry.reps || 0) };
      if (entry.kind && entry.kind !== "normal") out.kind = entry.kind;
      return [out];
    })
  })).filter((record) => record.sets.length);
  const session = {
    id, name: active.plan.name, profileId: active.profileId, started: active.started,
    program: active.program ?? null, ended: now, seconds: Math.max(0, Math.floor((now - active.started) / 1000)),
    sets: 0, exercises: 0, total: active.checked.flat().length, exerciseTotal: active.plan.exercises.length, records
  };
  // Ficha de origem (a original, quando o treino veio da cópia de uma semana do mesociclo) e o mesociclo,
  // para detectWeek() reconhecer a sessão mesmo que a ficha mude de nome.
  const planId = active.plan.sourcePlanId ?? active.plan.id ?? null;
  if (planId) session.planId = planId;
  if (active.plan.mesocycleId) {
    session.mesocycleId = active.plan.mesocycleId;
    if (active.plan.mesoWeek) session.mesoWeek = active.plan.mesoWeek;
  }
  session.sets = sessionSetCount(session) + records.reduce((n, r) => n + r.sets.filter((s) => s.kind === "warmup").length, 0);
  session.exercises = active.checked.filter((row) => row.length && row.every(Boolean)).length;
  if (note.trim()) session.note = note.trim();
  return session;
}

export function summarize(session, previousSessions) {
  return { records: recordsBroken(session, previousSessions) };
}

// Atualiza a ficha com as cargas e repetições feitas hoje (última série de trabalho de cada exercício).
export function planWithTodayLoads(plan, session) {
  const next = copy(plan);
  for (const item of next.exercises) {
    const record = session.records.find((r) => r.id === item.id);
    const work = record?.sets.filter((s) => s.kind !== "warmup") || [];
    if (!work.length) continue;
    const top = work.reduce((best, s) => (s.weight > best.weight ? s : best), work[0]);
    item.weight = top.weight;
    item.reps = top.reps;
  }
  return next;
}
