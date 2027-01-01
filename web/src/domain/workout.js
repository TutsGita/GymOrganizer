// Treino em andamento. O formato é o mesmo do app legado (plan, checked, log), com `kind` em cada série,
// para que a interface antiga continue abrindo um treino iniciado na nova.
import { exerciseTimeline, recordsBroken, sessionSetCount } from "./records.js";
import { KG_PER_LB } from "../core/numbers.js";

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

// Incremento de carga da progressão dupla, em kg: 2,5 kg em compostos; em isolados 1,25 kg com barra
// e 1 kg em halter, polia e máquina. Sem dado no catálogo, 2,5. Em lb: 5 lb (compostos) e 2,5 lb (isolados).
export function loadStep({ mechanic, equipment, unit = "kg" } = {}) {
  const isolation = mechanic === "isolation";
  if (unit === "lb") return (isolation ? 2.5 : 5) * KG_PER_LB;
  if (!isolation) return 2.5;
  return equipment === "barbell" || equipment === "e-z curl bar" ? 1.25 : 1;
}

// Faixa de repetições do exercício da ficha: { min, max } ou null (sem faixa).
export function repRange(item) {
  const min = num(item?.repsMin), max = num(item?.repsMax);
  return min && max && max > min ? { min, max } : null;
}

const isWorkSet = (s) => s && s.kind !== "warmup" && s.kind !== "drop";
const round2 = (v) => Math.round(v * 100) / 100;

// O que aparece como sugestão numa série.
// - Com faixa (repsMin–repsMax), progressão dupla: se da última vez todas as séries de trabalho chegaram ao
//   topo da faixa, sobe a carga (loadStep) e volta para repsMin; senão repete a carga com +1 repetição.
// - Sem faixa: o mesmo número de série da última vez, senão a carga da ficha.
// `info` = { mechanic, equipment, unit } do catálogo e dos ajustes (opcional).
export function suggestion(active, index, set, previous, info = {}) {
  const planned = active.plan.exercises[index];
  const entry = active.log?.[index]?.sets?.[set];
  const range = repRange(planned);
  if (range && entry?.kind !== "warmup") {
    const work = (previous || []).filter(isWorkSet).filter((s) => num(s.reps) !== null);
    if (!work.length) return { weight: num(planned?.weight), reps: num(planned?.reps) ?? range.max };
    const position = (active.log?.[index]?.sets || []).slice(0, set).filter(isWorkSet).length;
    const before = work[position] || work.at(-1);
    if (work.every((s) => num(s.reps) >= range.max)) {
      const top = Math.max(...work.map((s) => num(s.weight) || 0));
      return { weight: round2(top + loadStep(info)), reps: range.min, progress: "load" };
    }
    return { weight: num(before.weight), reps: Math.min(range.max, (num(before.reps) || 0) + 1), progress: "reps" };
  }
  const before = previous[set] || previous.at(-1);
  if (before) return { weight: num(before.weight), reps: num(before.reps) };
  return { weight: num(planned?.weight), reps: num(planned?.reps) };
}

// --- Bi-set, tri-set e circuito ---
// Exercícios seguidos com a mesma letra em `group` (2 ou mais) formam um bloco. A rodada r é a série r de
// cada exercício do bloco; a próxima série alterna entre eles e o descanso só começa no fim da rodada.
export const groupName = (size) => (size >= 4 ? "Circuito" : size === 3 ? "Tri-set" : size === 2 ? "Bi-set" : "");

export function groupBlocks(exercises = []) {
  const out = [];
  let i = 0;
  while (i < exercises.length) {
    const letter = exercises[i]?.group;
    let j = i + 1;
    if (letter) while (j < exercises.length && exercises[j]?.group === letter) j++;
    if (j - i >= 2) out.push({ start: i, end: j - 1, letter, size: j - i, name: groupName(j - i) });
    i = j;
  }
  return out;
}

export const blockOf = (exercises, index) => groupBlocks(exercises).find((b) => index >= b.start && index <= b.end) || null;

// Letras A, B, C... a partir de quais exercícios estão ligados ao de cima (linked[i]: i faz grupo com i-1).
// Exercício solto fica sem `group`. Não altera a entrada.
export function assignGroups(rows, linked) {
  const out = rows.map((row) => ({ ...row }));
  let letter = -1;
  for (let i = 0; i < out.length; i++) {
    const joinsAbove = i > 0 && Boolean(linked[i]);
    const joinsBelow = i + 1 < out.length && Boolean(linked[i + 1]);
    if (!joinsAbove && joinsBelow) letter++;
    if (joinsAbove || joinsBelow) out[i].group = String.fromCharCode(65 + (letter % 26));
    else delete out[i].group;
  }
  return out;
}

// Próxima série pendente, na ordem em que deve ser feita (alternando dentro dos blocos). -> { index, set } ou null
export function nextPending(active) {
  const exercises = active?.plan?.exercises || [];
  const checked = active?.checked || [];
  const blocks = groupBlocks(exercises);
  let i = 0;
  while (i < exercises.length) {
    const block = blocks.find((b) => b.start === i);
    if (block) {
      let rounds = 0;
      for (let k = block.start; k <= block.end; k++) rounds = Math.max(rounds, checked[k]?.length || 0);
      for (let r = 0; r < rounds; r++) {
        for (let k = block.start; k <= block.end; k++) if (checked[k] && r < checked[k].length && !checked[k][r]) return { index: k, set: r };
      }
      i = block.end + 1;
    } else {
      const set = (checked[i] || []).findIndex((done) => !done);
      if (set >= 0) return { index: i, set };
      i++;
    }
  }
  return null;
}

const restOf = (active, item) => {
  const own = num(item?.rest);
  return own !== null && own >= 0 ? own : Number(active.rest) || 0;
};

// Segundos de descanso depois de concluir a série (0 = sem descanso):
// - aquecimento não descansa;
// - série seguida de drop set emenda no drop (vale também entre um drop e outro);
// - dentro de um bloco, só no fim da rodada (com o descanso do último exercício do bloco);
// - fora disso, o descanso do exercício (`rest`) ou o padrão do treino.
export function restAfter(active, index, set) {
  if (!active.checked.flat().some((done) => !done)) return 0;
  const sets = active.log[index]?.sets || [];
  if (sets[set]?.kind === "warmup") return 0;
  if (sets[set + 1]?.kind === "drop" && !active.checked[index][set + 1]) return 0;
  const exercises = active.plan.exercises;
  const block = blockOf(exercises, index);
  if (block) {
    for (let k = block.start; k <= block.end; k++) {
      if (k !== index && set < (active.checked[k]?.length || 0) && !active.checked[k][set]) return 0;
    }
    return restOf(active, exercises[block.end]);
  }
  return restOf(active, exercises[index]);
}

export function toggleSet(active, index, set, previous, now = Date.now(), info = {}) {
  const next = copy(active);
  const done = !next.checked[index][set];
  const entry = next.log[index].sets[set];
  if (done) {
    const hint = suggestion(next, index, set, previous, info);
    if (entry.weight === null || entry.weight === undefined) entry.weight = hint.weight ?? 0;
    if (entry.reps === null || entry.reps === undefined) entry.reps = hint.reps ?? 0;
  }
  next.checked[index][set] = done;
  const rest = done ? restAfter(next, index, set) : 0;
  if (done && rest > 0) {
    next.restUntil = now + rest * 1000;
    next.restTotal = rest;
  } else if (!done) {
    next.restUntil = 0;
  }
  return next;
}

// Troca as séries de aquecimento ainda não feitas do exercício pelas geradas, antes da 1ª série de trabalho.
// sets: [{ weight (kg), reps }]
export function setWarmup(active, index, sets) {
  const next = copy(active);
  const log = next.log[index];
  const keep = log.sets.map((s, i) => ({ s, done: next.checked[index][i] })).filter(({ s, done }) => s.kind !== "warmup" || done);
  let at = keep.findIndex(({ s }) => s.kind !== "warmup");
  if (at < 0) at = keep.length;
  const fresh = sets.map((s) => ({ s: { weight: s.weight, reps: s.reps, kind: "warmup" }, done: false }));
  const all = [...keep.slice(0, at), ...fresh, ...keep.slice(at)];
  log.sets = all.map(({ s }) => s);
  next.checked[index] = all.map(({ done }) => done);
  next.plan.exercises[index].sets = all.length;
  return next;
}

export function updateSet(active, index, set, patch) {
  const next = copy(active);
  const entry = next.log[index].sets[set];
  Object.assign(entry, patch);
  // undefined apaga o campo (tirar o RPE ou a nota); null continua valendo "vazio" em weight/reps.
  for (const [key, value] of Object.entries(patch)) if (value === undefined) delete entry[key];
  if (patch.kind === "normal") delete entry.kind;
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
      // RPE, nota e reduções do drop set (o legado grava `drops`) vão para o histórico.
      const rpe = num(entry.rpe);
      if (rpe !== null && rpe >= 6 && rpe <= 10) out.rpe = rpe;
      if (typeof entry.note === "string" && entry.note.trim()) out.note = entry.note.trim().slice(0, 140);
      if (Array.isArray(entry.drops) && entry.drops.length) out.drops = copy(entry.drops);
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
    // Com faixa, `reps` continua sendo o topo dela (a progressão dupla olha o histórico, não a ficha).
    if (!repRange(item)) item.reps = top.reps;
  }
  return next;
}
