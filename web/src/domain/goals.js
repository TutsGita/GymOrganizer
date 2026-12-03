// Metas com data: carga num exercício, peso corporal ou repetições numa série. Regras puras.
//
// Registro (store `goals`, esquema v4):
//   { id, profileId, kind: "lift" | "weight" | "reps", exerciseId?, target, unit?, deadline: "AAAA-MM-DD",
//     createdAt, doneAt? }
//   lift   = maior carga numa série de trabalho (kg) do exercício;
//   weight = peso corporal (kg) das pesagens (`measurements`);
//   reps   = mais repetições numa série de trabalho do exercício.
//
// goalProgress(meta, { sessions, measurements, now }) -> {
//   goal, unit, start, current, target, direction (1 sobe, −1 desce), progress (0–1), done, doneAt,
//   daysLeft, expired, trend: { perWeek, points } | null, forecastDate | null,
//   status: "feita" | "no-ritmo" | "atrasada" | "sem-tendencia" | "vencida", text
// }
// A previsão usa a mesma reta de mínimos quadrados do treinador (coach.js): valores dos últimos 56 dias, com 3+
// pontos cobrindo 7+ dias. Se a reta anda na direção da meta, a data em que ela cruza o alvo é a previsão.
import { regression } from "./coach.js";
import { addDays, dayNumber, diffDays, formatDateBR, fromDayNumber, isValidDate, localDateOf, localEpoch } from "./calendar.js";
import { exerciseTimeline } from "./records.js";

export const GOAL_KINDS = { lift: "Carga num exercício", weight: "Peso corporal", reps: "Repetições numa série" };
export const GOAL_TREND = { days: 56, minPoints: 3, minSpanDays: 7 };

const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const DAY_MS = 86_400_000;

export const goalUnit = (goal) => (goal?.kind === "reps" ? "reps" : "kg");
export const formatGoalValue = (value, unit) => (value === null || value === undefined ? "—" : `${nf1.format(value)} ${unit}`);

// Série de valores no tempo para o tipo de meta: [{ time, date, value }], do mais antigo ao mais novo.
export function goalSeries(goal, { sessions = [], measurements = [] } = {}) {
  if (goal.kind === "weight") {
    return measurements
      .filter((m) => Number(m.weight) > 0 && isValidDate(m.date) && (!goal.profileId || !m.profileId || m.profileId === goal.profileId))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((m) => ({ date: m.date, time: localEpoch(m.date), value: Number(m.weight) }));
  }
  if (!goal.exerciseId) return [];
  const mine = sessions.filter((s) => !goal.profileId || (s.profileId || "personal") === goal.profileId);
  return exerciseTimeline(mine, goal.exerciseId)
    .map((row) => ({ time: row.time, date: localDateOf(row.time), value: goal.kind === "reps" ? row.maxReps : row.maxWeight }))
    .filter((p) => Number.isFinite(p.value) && (goal.kind === "reps" || p.value > 0));
}

// Ponto de partida: o último valor até a criação da meta; sem nenhum, o primeiro depois dela.
function startValue(series, createdAt) {
  const before = series.filter((p) => p.time <= createdAt);
  return (before.at(-1) || series[0])?.value ?? null;
}

export function goalProgress(goal, { sessions = [], measurements = [], now = Date.now() } = {}) {
  const unit = goalUnit(goal);
  const target = Number(goal.target);
  const series = goalSeries(goal, { sessions, measurements });
  const createdAt = Number(goal.createdAt) || now;
  const start = startValue(series, createdAt);
  // Carga e repetições: o melhor desde a criação (recorde vale); peso: a última pesagem.
  const since = series.filter((p) => p.time >= createdAt - DAY_MS);
  let current;
  if (goal.kind === "weight") current = series.at(-1)?.value ?? null;
  else current = since.length ? Math.max(...since.map((p) => p.value)) : start;
  const direction = goal.kind === "weight" && start !== null && target < start ? -1 : 1;
  const reachedBy = (v) => v !== null && (direction > 0 ? v >= target : v <= target);
  const done = Boolean(goal.doneAt) || reachedBy(current);
  let progress = 0;
  if (done) progress = 1;
  else if (start !== null && current !== null && target !== start) progress = Math.max(0, Math.min(1, (current - start) / (target - start)));
  const today = localDateOf(now);
  const daysLeft = isValidDate(goal.deadline) ? diffDays(today, goal.deadline) : null;
  const expired = !done && daysLeft !== null && daysLeft < 0;

  // Tendência: reta dos valores recentes (na carga e nas reps, o melhor de cada dia).
  const from = now - GOAL_TREND.days * DAY_MS;
  const recent = series.filter((p) => p.time >= from && p.time <= now + DAY_MS);
  let trend = null;
  let forecastDate = null;
  if (recent.length >= GOAL_TREND.minPoints && (recent.at(-1).time - recent[0].time) / DAY_MS >= GOAL_TREND.minSpanDays) {
    const x0 = recent[0].time;
    const fit = regression(recent.map((p) => ({ x: (p.time - x0) / DAY_MS, y: p.value })));
    trend = { perWeek: Math.round(fit.slope * 7 * 100) / 100, points: recent.length };
    const xNow = (now - x0) / DAY_MS;
    const yNow = fit.intercept + fit.slope * xNow;
    if (!done && fit.slope * direction > 1e-6) {
      const days = Math.max(0, Math.ceil((target - yNow) / fit.slope));
      if (days <= 3 * 365) forecastDate = fromDayNumber(dayNumber(today) + days);
    }
  }

  let status;
  if (done) status = "feita";
  else if (expired) status = "vencida";
  else if (!forecastDate) status = "sem-tendencia";
  else status = !goal.deadline || forecastDate <= goal.deadline ? "no-ritmo" : "atrasada";

  const left = current === null ? null : Math.abs(target - current);
  const texts = {
    feita: goal.doneAt ? `Meta atingida em ${formatDateBR(localDateOf(goal.doneAt))}.` : "Meta atingida.",
    vencida: `O prazo passou em ${formatDateBR(goal.deadline)}${left !== null ? `; faltaram ${formatGoalValue(left, unit)}` : ""}. Ajuste a data ou a meta.`,
    "sem-tendencia": current === null
      ? (goal.kind === "weight" ? "Registre o peso para acompanhar a meta." : "Registre o exercício num treino para acompanhar a meta.")
      : trend ? "No ritmo atual a meta não chega. Revise o treino ou a dieta." : "Com mais registros nas próximas semanas aparece a previsão.",
    "no-ritmo": `No ritmo atual, chega lá por volta de ${forecastDate ? formatDateBR(forecastDate) : ""}.`,
    atrasada: `No ritmo atual, chega lá por volta de ${forecastDate ? formatDateBR(forecastDate) : ""}, depois do prazo.`
  };
  return { goal, unit, start, current, target, direction, progress, done, doneAt: goal.doneAt || null, daysLeft, expired, trend, forecastDate, status, text: texts[status] };
}

// Metas que acabaram de ser atingidas e ainda não têm `doneAt`: registros prontos para gravar.
export function newlyDone(goals, ctx = {}) {
  const now = ctx.now ?? Date.now();
  return (goals || []).filter((g) => !g.doneAt && goalProgress(g, ctx).done).map((g) => ({ ...g, doneAt: now }));
}

// Metas atingidas entre duas datas (inclusive), para o relatório do mês.
export const goalsDoneBetween = (goals, first, last) => (goals || []).filter((g) => g.doneAt && localDateOf(g.doneAt) >= first && localDateOf(g.doneAt) <= last);

// "Supino reto: 100 kg até 31/03/2027"
export function goalTitle(goal, nameOf = (id) => id) {
  const value = formatGoalValue(Number(goal.target), goalUnit(goal));
  if (goal.kind === "weight") return `Peso corporal: ${value}`;
  return `${nameOf(goal.exerciseId) || "Exercício"}: ${value}`;
}

export function validateGoal(input = {}, { now = Date.now() } = {}) {
  const errors = {};
  if (!Object.hasOwn(GOAL_KINDS, input.kind)) errors.kind = "Escolha o tipo de meta.";
  if (input.kind !== "weight" && !input.exerciseId) errors.exerciseId = "Escolha o exercício.";
  const target = Number(input.target);
  if (input.target === "" || input.target === null || input.target === undefined || !Number.isFinite(target) || target <= 0) errors.target = input.kind === "reps" ? "Informe as repetições." : "Informe o valor em kg.";
  else if (input.kind === "reps" && (!Number.isInteger(target) || target > 500)) errors.target = "Use um número inteiro de repetições.";
  else if (input.kind !== "reps" && target > 1000) errors.target = "Valor alto demais.";
  if (!isValidDate(input.deadline)) errors.deadline = "Escolha a data.";
  else if (!input.id && input.deadline < localDateOf(now)) errors.deadline = "Escolha uma data a partir de hoje.";
  return { valid: !Object.keys(errors).length, errors };
}

// Registro limpo para put("goals", ...). Mudar o alvo, o tipo ou o exercício reabre a meta.
export function normalizeGoal(input, { id, profileId, now = Date.now(), previous = null } = {}) {
  const record = {
    id: input.id || id,
    profileId: input.profileId || profileId,
    kind: input.kind,
    target: Number(input.target),
    unit: input.kind === "reps" ? "reps" : "kg",
    deadline: input.deadline,
    createdAt: previous?.createdAt ?? input.createdAt ?? now
  };
  if (input.kind !== "weight") record.exerciseId = input.exerciseId;
  const same = previous && previous.kind === record.kind && previous.exerciseId === record.exerciseId && Number(previous.target) === record.target;
  if (same && previous.doneAt) record.doneAt = previous.doneAt;
  return record;
}

// Prazo padrão de uma meta nova: 12 semanas a partir de hoje.
export const defaultDeadline = (now = Date.now()) => addDays(localDateOf(now), 84);
