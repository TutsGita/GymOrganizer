// Sinais do treinador e da recuperação. Leem as listas cruas do store (a referência só muda quando a store
// muda), então marcar uma série no treino em andamento não recalcula as dicas nem a recuperação.
import { computed, signal } from "@preact/signals";
import { activeProfile, activeProfileId, data, settings } from "../../data/store.js";
import { catalogVersion, exerciseName, getExercise } from "../../catalog/catalog.js";
import { analyze } from "../../domain/coach.js";
import { estimateRecovery, planFatigue } from "../../domain/recovery.js";
import { buildCoachContext, visibleTips } from "./logic.js";

const EMPTY = Object.freeze([]);
const EMPTY_OBJ = Object.freeze({});
const raw = (store) => computed(() => data.value?.[store] || EMPTY);

const sessions = raw("sessions");
const plans = raw("plans");
const measurements = raw("measurements");
const reminders = raw("reminders");
const reminderLog = raw("reminderLog");
const sleep = raw("sleep");
const mesocycles = raw("mesocycles");
const wellness = computed(() => (data.value?.wellness || EMPTY).find((w) => w.profileId === activeProfileId.value)?.data || EMPTY_OBJ);
const sleepGoal = computed(() => settings.value.sleepGoalHours);
export const dismissedMap = computed(() => settings.value.coachDismissed || EMPTY_OBJ);

// Relógio das estimativas: avança quando uma tela do treinador abre (refreshClock), no máximo a cada minuto.
export const clock = signal(Date.now());
export function refreshClock(now = Date.now()) {
  if (now - clock.value >= 60_000) clock.value = now;
}

// Todas as dicas do perfil (inclusive as dispensadas), na ordem do analyze().
export const allTips = computed(() => {
  catalogVersion.value; // nomes e músculos secundários mudam quando o catálogo carrega
  const profileId = activeProfileId.value;
  if (!profileId) return EMPTY;
  return analyze(buildCoachContext({
    now: clock.value, profileId, profile: activeProfile.value,
    sessions: sessions.value, plans: plans.value, measurements: measurements.value, wellness: wellness.value,
    reminders: reminders.value, reminderLog: reminderLog.value, sleep: sleep.value, mesocycles: mesocycles.value,
    lookup: getExercise, nameOf: exerciseName, settings: { sleepGoalHours: sleepGoal.value }
  }));
});

export const coachTips = computed(() => visibleTips(allTips.value, dismissedMap.value, clock.value));

// Sessões do perfil ativo, para contar se já há dados suficientes.
export const sessionCount = computed(() => sessions.value.filter((s) => (s.profileId || "personal") === activeProfileId.value).length);

export const recovery = computed(() => {
  catalogVersion.value;
  return estimateRecovery(sessions.value, { now: clock.value, lookup: getExercise, profileId: activeProfileId.value });
});

export const activeMesocycles = computed(() => mesocycles.value.filter((m) => m.profileId === activeProfileId.value && m.status === "active"));

// Músculos principais da ficha ainda fadigados (planFatigue), para o aviso do próximo treino e ao iniciar.
export function fatigueFor(plan) {
  return plan ? planFatigue(plan, recovery.value, { lookup: getExercise }) : null;
}
