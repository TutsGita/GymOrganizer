import { newId } from "../core/ids.js";
import { localDate } from "../core/dates.js";
import { activeProfileId, activeWorkout, data, mySessions, put, remove, settings, setSetting, flushMirror } from "../data/store.js";
import { ASSET_BASE, exerciseName, getExercise } from "../catalog/catalog.js";
import * as W from "../domain/workout.js";
import { advanceProgram } from "../domain/programs.js";
import { advanceWeek, generateMesocycle, previousWeek } from "../domain/periodization.js";
import { dismissTip, mesoNextDay, pruneDismissed, startMesoWorkout, syncMeso } from "../features/coach/logic.js";
import { toast, workoutOpen } from "./router.js";

const copy = (v) => JSON.parse(JSON.stringify(v));

export const restDefault = () => Number(settings.value.rest ?? 90);

export async function startPlan(plan, program = null) {
  if (activeWorkout.value) { workoutOpen.value = true; toast("Você já tem um treino em andamento."); return; }
  const active = W.startWorkout(plan, { profileId: activeProfileId.value, program, rest: restDefault() });
  await put("activeSession", W.normalizeActive(active));
  workoutOpen.value = true;
}

export const startEmpty = () => startPlan({ id: null, name: "Treino livre", exercises: [] });

export async function saveWorkout(next) {
  await put("activeSession", { ...next, key: "current" });
}

export async function discardWorkout() {
  await remove("activeSession", "current");
  workoutOpen.value = false;
  toast("Treino descartado");
}

export async function finishActive({ note, updatePlan }) {
  const active = activeWorkout.value;
  const previous = mySessions.value;
  const session = W.finishWorkout(active, {
    id: newId("sessao"), note,
    nameOf: (id) => exerciseName(id),
    musclesOf: (id) => getExercise(id)?.primaryMuscles || []
  });
  const { records } = W.summarize(session, previous);
  if (records.length) session.prs = records.length;
  session.order = -Date.now(); // sessões novas ficam no topo, como o unshift do app legado
  await put("sessions", session);
  if (active.program?.id) {
    const program = data.value.programs.find((p) => p.id === active.program.id);
    const next = advanceProgram(program, active.program);
    if (next && next !== program) await put("programs", next);
  }
  // Treino de mesociclo vem de uma cópia da ficha: a original não recebe as cargas da semana.
  if (updatePlan && active.plan.id && !active.plan.mesocycleId) {
    const plan = data.value.plans.find((p) => p.id === active.plan.id);
    if (plan) await put("plans", W.planWithTodayLoads(plan, session));
  }
  await remove("activeSession", "current");
  workoutOpen.value = false;
  await syncMesocycles().catch(() => {});
  return { session, records };
}

// --- Periodização ---

const myMesos = () => (data.value.mesocycles || []).filter((m) => m.profileId === activeProfileId.value);

export async function createMesocycle(plan, { model, weeks, useRpe }) {
  const meso = generateMesocycle(plan, {
    model, weeks, useRpe, sessions: mySessions.value, lookup: getExercise,
    profileId: activeProfileId.value, now: Date.now(), id: newId("meso")
  });
  // Mesociclo ativo anterior da mesma ficha é encerrado: um por ficha.
  for (const old of myMesos().filter((m) => m.status === "active" && m.planId === plan.id)) {
    await put("mesocycles", { ...old, status: "done", finishedAt: Date.now() });
  }
  const record = { ...meso, syncedCompleted: 0 };
  await put("mesocycles", record);
  return record;
}

export async function stepMesoWeek(meso, delta) {
  const next = delta > 0 ? advanceWeek(meso) : previousWeek(meso);
  await put("mesocycles", next);
  return next;
}

export async function endMesocycle(meso) {
  await put("mesocycles", { ...meso, status: "done", finishedAt: Date.now() });
}

// Atualiza a semana dos mesociclos ativos pelas sessões gravadas (ver syncMeso).
export async function syncMesocycles(now = Date.now()) {
  for (const meso of myMesos()) {
    const next = syncMeso(meso, mySessions.value, now);
    if (next) await put("mesocycles", next);
  }
}

// Começa o treino da semana do mesociclo numa cópia da ficha (a original não muda).
export async function startMesoWeek(meso, { day, program = null } = {}) {
  if (activeWorkout.value) { workoutOpen.value = true; toast("Você já tem um treino em andamento."); return; }
  const plan = data.value.plans.find((p) => p.id === meso.planId);
  if (!plan) { toast("A ficha deste mesociclo não existe mais."); return; }
  const active = startMesoWorkout(plan, meso, {
    week: meso.currentWeek, day: day ?? mesoNextDay(meso, mySessions.value), profileId: activeProfileId.value, program, rest: restDefault()
  });
  await put("activeSession", W.normalizeActive(active));
  workoutOpen.value = true;
}

// --- Treinador ---

export async function dismissCoachTip(id) {
  const before = settings.value.coachDismissed || {};
  await setSetting("coachDismissed", dismissTip(before, id, Date.now()));
  toast("Dica dispensada por 14 dias", () => setSetting("coachDismissed", before));
}

export async function restoreCoachTips() {
  await setSetting("coachDismissed", {});
  toast("Dicas dispensadas de volta");
}

export const pruneCoachDismissed = () => {
  const map = settings.value.coachDismissed;
  if (!map) return null;
  const next = pruneDismissed(map, Date.now());
  return Object.keys(next).length !== Object.keys(map).length ? setSetting("coachDismissed", next) : null;
};

export async function savePlan(plan) {
  const plans = data.value.plans;
  const existing = plans.find((p) => p.id === plan.id);
  const order = existing?.order ?? (Math.max(-1, ...plans.map((p) => p.order ?? 0)) + 1);
  const record = { ...existing, ...copy(plan), id: plan.id || newId("ficha"), profileId: existing?.profileId || activeProfileId.value, order, legacyHadProfile: true };
  await put("plans", record);
  return record;
}

export async function deletePlan(id) {
  const plan = data.value.plans.find((p) => p.id === id);
  await remove("plans", id);
  // Rotinas que usavam a ficha ficam com a etapa vazia, como no app legado.
  for (const program of data.value.programs.filter((p) => p.slots?.includes(id))) {
    await put("programs", { ...program, slots: program.slots.map((s) => (s === id ? "" : s)) });
  }
  return plan;
}

export async function saveProgram(program) {
  const programs = data.value.programs;
  const existing = programs.find((p) => p.id === program.id);
  const order = existing?.order ?? (Math.max(-1, ...programs.map((p) => p.order ?? 0)) + 1);
  const sameSlots = existing?.mode === program.mode && existing.slots.join("|") === program.slots.join("|");
  const record = { ...existing, ...program, id: program.id || newId("plano"), next: sameSlots ? existing.next || 0 : 0, profileId: existing?.profileId || activeProfileId.value, order, legacyHadProfile: true };
  await put("programs", record);
  return record;
}

export async function saveWeight(date, weight) {
  const id = `${activeProfileId.value}:${date}`;
  const existing = data.value.measurements.find((m) => m.id === id);
  const record = { ...existing, id, profileId: activeProfileId.value, date, weight };
  delete record.impedance; // como o app legado: peso digitado à mão apaga a impedância do dia
  await put("measurements", record);
}

export async function addWater(ml, day = localDate(Date.now())) {
  const profileId = activeProfileId.value;
  const current = data.value.wellness.find((w) => w.profileId === profileId)?.data || {};
  const entries = Array.isArray(current.water?.[day]) ? current.water[day] : [];
  const goal = current.waterGoal || 2000;
  const next = { ...current, water: { ...current.water, [day]: [...entries, { id: newId("agua"), ml }] }, waterTargets: { ...current.waterTargets, [day]: current.waterTargets?.[day] || goal } };
  await put("wellness", { profileId, data: next });
}

export const waterTotal = (entries) => (Array.isArray(entries) ? entries.reduce((s, e) => s + Number(e.ml || 0), 0) : Number(entries || 0));

export async function setNote(kind, key, text) {
  const map = { ...(settings.value[kind] || {}) };
  if (text.trim()) map[key] = text; else delete map[key];
  await setSetting(kind, map);
}

export async function selectProfile(id) {
  await setSetting("activeProfileId", id);
}

export async function saveProfile(profile) {
  await put("profiles", profile);
}

// Abre uma tela do app anterior (balança, nutrição, conquistas…) na mesma WebView.
export function openLegacy(page = "home") {
  flushMirror();
  window.location.href = `${ASSET_BASE}index.html#${page}`;
}
