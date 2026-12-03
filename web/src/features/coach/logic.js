// Regras de tela do treinador, da recuperação, da periodização e da substituição. Funções puras (sem
// Preact e sem banco), testadas em tests/coach-ui.test.js. As regras de negócio ficam em src/domain/.
import { COACH_THRESHOLDS } from "../../domain/coach.js";
import { applyWeek, detectWeek, isProgramMeso, mesoPart, setWeek } from "../../domain/periodization.js";
import { startWorkout } from "../../domain/workout.js";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

// --- Treinador: contexto do analyze() -------------------------------------------------------------------

// Meta de sono do perfil: settings.sleepGoalHours é { perfil: horas } (aba Saúde) ou um número antigo.
export function sleepGoalOf(settings = {}, profileId) {
  const goals = settings.sleepGoalHours;
  const value = typeof goals === "object" && goals ? goals[profileId] : goals;
  return Number(value) >= 4 && Number(value) <= 12 ? Number(value) : COACH_THRESHOLDS.sleep.goalHours;
}

// Cópia da ficha com a semana atual de cada mesociclo ativo, só em memória (não é gravada). Vai antes da
// ficha original para o treinador usar a faixa da semana (target.repsMax) ao sugerir carga. No ondulatório
// vale o dia de faixa mais alta, para um treino de força não parecer "topo da faixa" de um de resistência.
export function periodizedPlans(plans = [], mesocycles = []) {
  const out = [];
  for (const meso of mesocycles) {
    if (meso?.status !== "active") continue;
    const week = meso.weekPlan?.[Math.min(Math.max(1, meso.currentWeek), meso.weeks) - 1];
    if (!week) continue;
    const day = week.days.reduce((best, d, i) => (d.repsMax > week.days[best].repsMax ? i : best), 0);
    // Rotina inteira: uma cópia por ficha da rotina.
    for (const planId of isProgramMeso(meso) ? meso.planIds : [meso.planId]) {
      const plan = plans.find((p) => p.id === planId);
      const part = mesoPart(meso, planId);
      if (plan && part) out.push(applyWeek(plan, part, { week: meso.currentWeek, day }));
    }
  }
  return out;
}

// Monta o contexto de analyze() a partir dos dados do perfil ativo. `settings` é o objeto de ajustes.
// As dispensas não entram aqui: a tela filtra com visibleTips() para poder contar as dispensadas.
export function buildCoachContext({
  now = Date.now(), profileId, profile = null, sessions = [], plans = [], measurements = [], wellness = {},
  reminders = [], reminderLog = [], sleep = [], mesocycles = [], lookup, nameOf, settings = {}
} = {}) {
  const pid = profileId ?? profile?.id;
  return {
    now,
    profileId: pid,
    sessions, measurements, reminders, reminderLog, sleep, mesocycles,
    plans: [...periodizedPlans(plans, mesocycles), ...plans],
    wellness: wellness || {},
    lookup,
    nameOf,
    goals: { sleepHours: sleepGoalOf(settings, pid) }
  };
}

// --- Treinador: dispensas ---------------------------------------------------------------------------------
// settings.coachDismissed = { id da dica: epoch em ms do momento em que foi dispensada }.

export const DISMISS_DAYS = 14;

const validTime = (value) => typeof value === "number" && Number.isFinite(value);

// Dispensas que ainda valem, como { id: até } (o formato que analyze() aceita em `dismissed`).
export function dismissedUntil(map, now = Date.now(), days = DISMISS_DAYS) {
  const out = {};
  for (const [id, at] of Object.entries(map || {})) {
    if (!validTime(at)) continue;
    const until = at + days * DAY_MS;
    if (now < until) out[id] = until;
  }
  return out;
}

export const isDismissed = (map, id, now = Date.now(), days = DISMISS_DAYS) => Object.hasOwn(dismissedUntil(map, now, days), id);

// Tira as dispensas vencidas (e valores inválidos).
export function pruneDismissed(map, now = Date.now(), days = DISMISS_DAYS) {
  const keep = dismissedUntil(map, now, days);
  return Object.fromEntries(Object.entries(map || {}).filter(([id]) => Object.hasOwn(keep, id)));
}

export const dismissTip = (map, id, now = Date.now()) => ({ ...pruneDismissed(map, now), [id]: now });

// Dicas que aparecem (as dispensadas há menos de 14 dias saem). Mantém a ordem do analyze().
export function visibleTips(tips, map, now = Date.now()) {
  const hidden = dismissedUntil(map, now);
  return (tips || []).filter((tip) => !Object.hasOwn(hidden, tip.id));
}

// Quantas das dicas atuais estão dispensadas (para "Mostrar de novo").
export const dismissedCount = (tips, map, now = Date.now()) => (tips || []).length - visibleTips(tips, map, now).length;

// --- Treinador: grupos, ícones e ações ---------------------------------------------------------------------

export const TIP_GROUPS = [
  { key: "carga", label: "Carga", kinds: ["carga", "reps-baixas", "rpe", "inatividade", "primeiro-treino"] },
  { key: "volume", label: "Volume e frequência", kinds: ["volume", "frequencia"] },
  { key: "equilibrio", label: "Equilíbrio", kinds: ["equilibrio", "negligenciado"] },
  { key: "forca", label: "Força", kinds: ["forca", "plato"] },
  { key: "peso", label: "Peso e dieta", kinds: ["peso", "proteina"] },
  { key: "recuperacao", label: "Recuperação e sono", kinds: ["deload", "sono"] },
  { key: "saude", label: "Saúde", kinds: ["adesao"] }
];

// Grupos na ordem acima, só os que têm dica; tipo desconhecido vai para "Outras dicas".
export function groupTips(tips) {
  const known = new Set(TIP_GROUPS.flatMap((g) => g.kinds));
  const groups = TIP_GROUPS.map((g) => ({ key: g.key, label: g.label, tips: (tips || []).filter((t) => g.kinds.includes(t.kind)) }));
  const other = (tips || []).filter((t) => !known.has(t.kind));
  if (other.length) groups.push({ key: "outras", label: "Outras dicas", tips: other });
  return groups.filter((g) => g.tips.length);
}

const KIND_ICONS = {
  carga: "chart", "reps-baixas": "chart", rpe: "bolt", volume: "layers", frequencia: "calendar", equilibrio: "layers", negligenciado: "layers", forca: "bolt", plato: "minus", deload: "battery",
  peso: "scale", proteina: "food", sono: "moon", adesao: "pill", inatividade: "calendar", "primeiro-treino": "play"
};
const HEALTH_KINDS = new Set(["peso", "proteina", "sono", "adesao", "deload"]);

// Ícone e tom da dica. Aviso sempre usa o triângulo (a severidade não depende só da cor).
export function tipLook(tip) {
  if (tip.severity === "aviso") return { icon: "alert", tone: "warn", label: "Atenção" };
  if (tip.severity === "destaque") return { icon: KIND_ICONS[tip.kind] || "spark", tone: "accent", label: "Destaque" };
  return { icon: KIND_ICONS[tip.kind] || "info", tone: HEALTH_KINDS.has(tip.kind) ? "health" : "muted", label: "Dica" };
}

// O que o botão da dica faz, em termos de tela. `nextPlanId`: ficha do próximo treino (ou null).
// Tipos: exercise { id }, plan-edit { id }, periodize { planId }, train, create-plan, start, health.
export function tipAction(tip, { nextPlanId = null, hasPlans = false } = {}) {
  const action = tip?.action;
  switch (action?.type) {
    case "increase-load":
    case "decrease-load": return { type: "exercise", id: action.exerciseId, label: "Abrir exercício" };
    case "substitute": return { type: "exercise", id: action.exerciseId, label: "Ver alternativas" };
    case "add-exercise": return nextPlanId ? { type: "plan-edit", id: nextPlanId, label: "Editar ficha" } : { type: "train", label: "Abrir fichas" };
    case "deload": return nextPlanId ? { type: "periodize", planId: nextPlanId, label: "Periodizar ficha" } : { type: "train", label: "Abrir fichas" };
    case "open-reminder": return { type: "health", label: "Abrir Saúde" };
    case "start-workout":
      if (nextPlanId) return { type: "start", label: "Iniciar treino" };
      return hasPlans ? { type: "train", label: "Escolher ficha" } : { type: "create-plan", label: "Criar ficha" };
    default: break;
  }
  if (tip?.kind === "forca" && tip.evidence?.exerciseId) return { type: "exercise", id: tip.evidence.exerciseId, label: "Abrir exercício" };
  if (["peso", "proteina", "sono", "adesao"].includes(tip?.kind)) return { type: "health", label: "Abrir Saúde" };
  return null;
}

// --- Recuperação --------------------------------------------------------------------------------------------

export const RECOVERY_LEVEL = { fresca: 1, recuperando: 2, fadigada: 3 };

// Nível do mapa corporal por grupo (1 pronta, 2 recuperando, 3 fadigada). O BodyMap pinta cada região com o
// maior nível entre os grupos que a cobrem, ou seja, o estado mais fadigado.
export const recoveryLevels = (list) => new Map((list || []).map((item) => [item.muscle, RECOVERY_LEVEL[item.state] || 1]));

// Os mais fadigados que ainda não estão prontos (a lista do domínio já vem do menos ao mais recuperado).
export const mostFatigued = (list, limit = 3) => (list || []).filter((item) => item.state !== "fresca").slice(0, limit);

// "pronto em 30 h", "pronto em 3 dias", "pronto".
export function readyText(item, now = Date.now()) {
  const hours = item?.readyAt ? Math.max(1, Math.ceil((item.readyAt - now) / HOUR_MS)) : item?.hoursToReady || 0;
  if (!hours || item?.state === "fresca") return "pronto";
  if (hours < 48) return `pronto em ${hours} h`;
  return `pronto em ${Math.round(hours / 24)} dias`;
}

// "treinado hoje", "treinado há 2 dias", "sem treino nos últimos 8 dias".
export function lastTrainedText(item, now = Date.now()) {
  if (!item?.lastAt) return "sem treino nos últimos 8 dias";
  const hours = (now - item.lastAt) / HOUR_MS;
  if (hours < 24) return `treinado há ${Math.max(1, Math.round(hours))} h`;
  const days = Math.round(hours / 24);
  return `treinado há ${days} ${days === 1 ? "dia" : "dias"}`;
}

export const capitalize = (text) => (text ? text[0].toUpperCase() + text.slice(1) : "");

// --- Periodização --------------------------------------------------------------------------------------------

// Nomes e explicações curtas dos modelos do assistente (as chaves são as de domain/periodization.js).
export const MODEL_OPTIONS = [
  { key: "linear", label: "Linear", text: "As repetições caem e a carga sobe um pouco a cada semana." },
  { key: "undulating", label: "Ondulatória", text: "Cada treino da semana alterna força, hipertrofia e resistência." },
  { key: "block", label: "Blocos", text: "Primeiro volume, depois intensidade, por fim um pico de força." }
];
export const modelLabel = (key) => MODEL_OPTIONS.find((m) => m.key === key)?.label || key;

// Mesociclo ativo que cobre a ficha: o da própria ficha ou o da rotina inteira que a inclui.
export const activeMesoFor = (mesocycles, planId) => (mesocycles || []).find((m) => m.status === "active" && (m.planId === planId || (isProgramMeso(m) && m.planIds.includes(planId)))) || null;
export const activeMesoForProgram = (mesocycles, programId) => (mesocycles || []).find((m) => m.status === "active" && m.programId === programId) || null;

// Avança a semana do mesociclo quando passam semanas de calendário com treino desta ficha (detectWeek).
// Conta só as semanas novas desde a última sincronização (`syncedCompleted`), então voltar uma semana à mão
// para repeti-la continua valendo. Devolve o mesociclo atualizado ou null se nada mudou.
export function syncMeso(meso, sessions, now = Date.now()) {
  if (!meso || meso.status !== "active") return null;
  const found = detectWeek(meso, sessions, { now });
  const seen = Number(meso.syncedCompleted) || 0;
  if (found.completedWeeks <= seen) return null;
  return { ...setWeek(meso, meso.currentWeek + (found.completedWeeks - seen)), syncedCompleted: found.completedWeeks };
}

// Qual dia do ondulatório vem agora (treinos desta ficha na semana, em ciclo; na rotina inteira, treinos de
// qualquer ficha da rotina). Linear e blocos: 0.
export function mesoNextDay(meso, sessions, now = Date.now()) {
  const days = meso?.weekPlan?.[meso.currentWeek - 1]?.days?.length || 1;
  if (days <= 1) return 0;
  return detectWeek(meso, sessions, { now }).sessionsThisWeek % days;
}

// Treino em andamento de uma semana do mesociclo, a partir de uma CÓPIA da ficha com os alvos (applyWeek).
// A ficha original não muda. A sessão finalizada leva planId (ficha original) e mesocycleId.
export function startMesoWorkout(plan, meso, { week = meso.currentWeek, day = 0, profileId, program = null, rest = 90, now = Date.now() } = {}) {
  const copy = applyWeek(plan, mesoPart(meso, plan.id) || meso, { week, day });
  const active = startWorkout(copy, { profileId, program, rest, now });
  active.plan = { ...active.plan, sourcePlanId: copy.sourcePlanId, mesocycleId: copy.mesocycleId, mesoWeek: copy.mesoWeek, mesoDay: copy.mesoDay };
  return active;
}

// "3 × 8–10 · 62,5 kg · RPE 8" para um alvo de weekTargets() ou o `target` de um exercício da cópia.
export function targetText({ sets, repsMin, repsMax, weight, rpe }, formatKg = (v) => `${v} kg`) {
  const reps = repsMin && repsMax && repsMin !== repsMax ? `${repsMin}–${repsMax}` : String(repsMax ?? repsMin ?? "");
  return [sets ? `${sets} × ${reps}` : `${reps} reps`, weight ? formatKg(weight) : null, rpe ? `RPE ${rpe}` : null].filter(Boolean).join(" · ");
}

// --- Substituição ----------------------------------------------------------------------------------------------

// Filtros rápidos do "Trocar exercício", nos termos que suggestSubstitutes() aceita.
export const SWAP_FILTERS = [
  { key: "sem-barra", label: "Sem barra", equipment: ["barbell", "e-z curl bar"] },
  { key: "sem-maquina", label: "Sem máquina", equipment: ["machine"] },
  { key: "poupar-ombro", label: "Poupar ombro", spare: ["shoulders"] },
  { key: "poupar-joelho", label: "Poupar joelho", spare: ["quadriceps"] },
  { key: "poupar-lombar", label: "Poupar lombar", spare: ["lower back"] }
];

export function swapOptions(keys = []) {
  const chosen = SWAP_FILTERS.filter((f) => keys.includes(f.key));
  return {
    unavailableEquipment: [...new Set(chosen.flatMap((f) => f.equipment || []))],
    spareMuscles: [...new Set(chosen.flatMap((f) => f.spare || []))]
  };
}

export const toggleKey = (keys, key) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]);
