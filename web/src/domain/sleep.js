// Diário de sono: duração, médias, dívida de sono, regularidade de horário, tendência e relação com o treino.
//
// API (detalhes em web/docs-domain.md):
//   sleepMinutes(entry)                                   -> minutos dormidos (atravessa meia-noite) | null
//   validateSleep(input) / normalizeSleep(input, opções)  -> validação em português / registro limpo
//   averageSleep(entries, { days = 7, now })              -> { nights, minutes, hours, quality, awakenings }
//   sleepDebt(entries, { days = 7, goalHours = 8, now })  -> { minutes, hours, nightsBelowGoal, ... }
//   scheduleConsistency(entries, { days = 14, now })      -> { bedtime, wake, bedtimeSd, wakeSd, score, label }
//   sleepTrend(entries, { days = 7, now })                -> { current, previous, deltaMinutes, direction }
//   sleepPerformance(entries, sessions, opções)           -> { enough, r, strength, text, ... }
//   sleepSummary(entries, sessions, opções)               -> tudo acima de uma vez
//
// Premissas:
// - SleepEntry.date é o dia em que a pessoa ACORDOU. bedtime 23:30 e wake 07:00 = 7 h 30.
// - Uma noite por data: se houver duas entradas na mesma data, vale a última da lista.
// - Janelas de N dias terminam hoje (inclusive). Noites sem registro não contam (não viram zero).
// - Dívida = Σ (meta − dormido) nas noites registradas da janela, sem ficar negativa (noites longas pagam
//   parte da dívida). Meta padrão 8 h, configurável.
// - Regularidade usa média e desvio padrão circulares (funciona com horários que atravessam a meia-noite).
//   Desvio médio até 30 min = "regular", até 60 min = "variável", acima = "irregular". Pede 3+ noites.
// - Tendência compara a média dos últimos N dias com a dos N anteriores (3+ noites em cada); diferença
//   menor que 20 min = "estável".
// - Sono × desempenho: para cada treino com histórico anterior do exercício, desempenho = média de
//   (melhor 1RM estimado do exercício no treino ÷ melhor 1RM anterior). Liga ao sono da noite anterior
//   (registro com a data do treino). Só calcula com 8+ pares. É correlação, não causa.
import { addDays, fromMinutes, isValidDate, isValidTime, localDateOf, toMinutes } from "./calendar.js";
import { e1rm } from "./records.js";

export const SLEEP_DEFAULTS = { goalHours: 8, minPairs: 8, stableMinutes: 20, regularSd: 30, variableSd: 60, minNights: 3 };
export const SLEEP_LIMITS = { minMinutes: 30, maxMinutes: 16 * 60, notes: 500, awakenings: 50 };

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const round1 = (value) => Math.round(value * 10) / 10;
const todayOf = ({ today, now = Date.now() } = {}) => today || localDateOf(now);
// A data do treino é a do início (um treino que passa da meia-noite pertence à noite de sono anterior a ele).
const sessionTime = (session) => session.started ?? session.ended ?? 0;

// Minutos entre deitar e acordar, atravessando a meia-noite. Horários iguais ou inválidos: null.
export function sleepMinutes(entry) {
  const bed = toMinutes(entry?.bedtime);
  const wake = toMinutes(entry?.wake);
  if (bed === null || wake === null) return null;
  const minutes = (wake - bed + 1440) % 1440;
  return minutes === 0 ? null : minutes;
}
export const sleepHours = (entry) => { const m = sleepMinutes(entry); return m === null ? null : round1(m / 60); };

// "7 h 30" a partir de minutos.
export function formatDuration(minutes) {
  if (minutes === null || minutes === undefined) return "";
  const total = Math.round(minutes);
  const h = Math.floor(total / 60), m = total % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function validateSleep(input) {
  const errors = {};
  const e = isObject(input) ? input : {};
  if (!e.profileId) errors.profileId = "Perfil não informado.";
  if (!e.date) errors.date = "Informe o dia em que você acordou.";
  else if (!isValidDate(e.date)) errors.date = "Data inválida.";
  if (!isValidTime(e.bedtime)) errors.bedtime = "Horário de dormir inválido. Use HH:MM.";
  if (!isValidTime(e.wake)) errors.wake = "Horário de acordar inválido. Use HH:MM.";
  if (!errors.bedtime && !errors.wake) {
    const minutes = sleepMinutes(e);
    if (minutes === null || minutes < SLEEP_LIMITS.minMinutes) errors.wake = "O horário de acordar precisa ser depois do de dormir.";
    else if (minutes > SLEEP_LIMITS.maxMinutes) errors.wake = "Mais de 16 horas de sono. Confira os horários.";
  }
  if (!(Number.isInteger(e.quality) && e.quality >= 1 && e.quality <= 5)) errors.quality = "Dê uma nota de 1 a 5.";
  if (e.awakenings !== undefined && e.awakenings !== null && !(Number.isInteger(e.awakenings) && e.awakenings >= 0 && e.awakenings <= SLEEP_LIMITS.awakenings)) errors.awakenings = "Informe quantas vezes acordou (0 ou mais).";
  if (e.notes !== undefined && e.notes !== null && (typeof e.notes !== "string" || e.notes.length > SLEEP_LIMITS.notes)) errors.notes = `Use até ${SLEEP_LIMITS.notes} caracteres.`;
  return { valid: !Object.keys(errors).length, errors };
}

// Registro limpo. Id padrão = "<perfil>:<data>" (uma noite por dia e por perfil: gravar de novo substitui).
export function normalizeSleep(input, { id } = {}) {
  const out = { id: input.id || id || `${input.profileId}:${input.date}`, profileId: input.profileId, date: input.date, bedtime: input.bedtime, wake: input.wake, quality: Number(input.quality) };
  if (Number.isInteger(input.awakenings)) out.awakenings = input.awakenings;
  const notes = typeof input.notes === "string" ? input.notes.trim() : "";
  if (notes) out.notes = notes;
  return out;
}

// Uma noite por data, dentro de [hoje − days + 1, hoje], com a duração calculada.
export function nightsIn(entries, { days = 7, ...when } = {}) {
  const today = todayOf(when);
  const from = addDays(today, -(days - 1));
  const byDate = new Map();
  for (const entry of entries || []) {
    if (!entry || !isValidDate(entry.date) || entry.date < from || entry.date > today) continue;
    const minutes = sleepMinutes(entry);
    if (minutes === null) continue;
    byDate.set(entry.date, { ...entry, minutes });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

const mean = (values) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null);

export function averageSleep(entries, { days = 7, ...when } = {}) {
  const nights = nightsIn(entries, { days, ...when });
  const minutes = mean(nights.map((n) => n.minutes));
  const quality = mean(nights.map((n) => Number(n.quality)).filter((q) => q >= 1 && q <= 5));
  const awakenings = mean(nights.map((n) => n.awakenings).filter(Number.isFinite));
  return {
    days, nights: nights.length,
    minutes: minutes === null ? null : Math.round(minutes),
    hours: minutes === null ? null : round1(minutes / 60),
    quality: quality === null ? null : round1(quality),
    awakenings: awakenings === null ? null : round1(awakenings)
  };
}

export function sleepDebt(entries, { days = 7, goalHours = SLEEP_DEFAULTS.goalHours, ...when } = {}) {
  const goal = Math.round(goalHours * 60);
  const nights = nightsIn(entries, { days, ...when });
  const net = nights.reduce((sum, n) => sum + (goal - n.minutes), 0);
  const minutes = Math.max(0, net);
  return {
    days, goalMinutes: goal, nights: nights.length, minutes, hours: round1(minutes / 60),
    surplusMinutes: Math.max(0, -net), nightsBelowGoal: nights.filter((n) => n.minutes < goal).length
  };
}

// Média e desvio padrão circulares de horários (minutos do dia).
export function circularStats(minutesList) {
  if (!minutesList.length) return { mean: null, sd: null };
  let sin = 0, cos = 0;
  for (const m of minutesList) { const a = (m / 1440) * 2 * Math.PI; sin += Math.sin(a); cos += Math.cos(a); }
  const meanAngle = Math.atan2(sin / minutesList.length, cos / minutesList.length);
  const r = Math.min(1, Math.hypot(sin, cos) / minutesList.length);
  const sd = r >= 1 ? 0 : (Math.sqrt(-2 * Math.log(r)) * 1440) / (2 * Math.PI);
  return { mean: (((meanAngle / (2 * Math.PI)) * 1440) % 1440 + 1440) % 1440, sd };
}

export function scheduleConsistency(entries, { days = 14, ...when } = {}) {
  const nights = nightsIn(entries, { days, ...when });
  if (nights.length < SLEEP_DEFAULTS.minNights) return { days, nights: nights.length, enough: false, bedtime: null, wake: null, bedtimeSd: null, wakeSd: null, score: null, label: null };
  const bed = circularStats(nights.map((n) => toMinutes(n.bedtime)));
  const wake = circularStats(nights.map((n) => toMinutes(n.wake)));
  const spread = (bed.sd + wake.sd) / 2;
  const label = spread <= SLEEP_DEFAULTS.regularSd ? "regular" : spread <= SLEEP_DEFAULTS.variableSd ? "variável" : "irregular";
  return {
    days, nights: nights.length, enough: true,
    bedtime: fromMinutes(bed.mean), wake: fromMinutes(wake.mean),
    bedtimeSd: Math.round(bed.sd), wakeSd: Math.round(wake.sd),
    score: Math.max(0, Math.min(100, Math.round(100 * (1 - (spread - 15) / 90)))),
    label
  };
}

export function sleepTrend(entries, { days = 7, ...when } = {}) {
  const today = todayOf(when);
  const current = averageSleep(entries, { days, today });
  const previous = averageSleep(entries, { days, today: addDays(today, -days) });
  const enough = current.nights >= SLEEP_DEFAULTS.minNights && previous.nights >= SLEEP_DEFAULTS.minNights;
  const delta = enough ? current.minutes - previous.minutes : null;
  const direction = delta === null ? null : Math.abs(delta) < SLEEP_DEFAULTS.stableMinutes ? "estável" : delta > 0 ? "subindo" : "caindo";
  return { days, current: current.minutes, previous: previous.minutes, deltaMinutes: delta, direction, enough };
}

// Desempenho de cada treino em relação ao histórico anterior: { date, index (1 = igual ao melhor anterior) }.
export function sessionPerformance(sessions) {
  const ordered = [...(sessions || [])].sort((a, b) => sessionTime(a) - sessionTime(b));
  const best = new Map();
  const out = [];
  for (const session of ordered) {
    const ratios = [];
    const tops = new Map();
    for (const record of session.records || []) {
      for (const set of record.sets || []) {
        if (set.kind === "warmup") continue;
        const value = e1rm(Number(set.weight) || 0, Number(set.reps) || 0);
        if (value > (tops.get(record.id) || 0)) tops.set(record.id, value);
      }
    }
    for (const [id, top] of tops) {
      const before = best.get(id);
      if (before > 0) ratios.push(top / before);
      if (top > (before || 0)) best.set(id, top);
    }
    if (ratios.length) out.push({ sessionId: session.id, date: localDateOf(sessionTime(session)), index: mean(ratios) });
  }
  return out;
}

function pearson(xs, ys) {
  const mx = mean(xs), my = mean(ys);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); dx += (xs[i] - mx) ** 2; dy += (ys[i] - my) ** 2; }
  return dx === 0 || dy === 0 ? 0 : num / Math.sqrt(dx * dy);
}

export function sleepPerformance(entries, sessions, { goalHours = SLEEP_DEFAULTS.goalHours, minPairs = SLEEP_DEFAULTS.minPairs } = {}) {
  const nights = new Map();
  for (const entry of entries || []) { const minutes = sleepMinutes(entry); if (minutes !== null && isValidDate(entry.date)) nights.set(entry.date, minutes); }
  const pairs = sessionPerformance(sessions).filter((p) => nights.has(p.date)).map((p) => ({ ...p, minutes: nights.get(p.date) }));
  if (pairs.length < minPairs) {
    return { enough: false, pairs: pairs.length, needed: minPairs, text: `Registre sono e treinos por mais alguns dias para ver a relação (${pairs.length} de ${minPairs} treinos com noite registrada).` };
  }
  const r = pearson(pairs.map((p) => p.minutes), pairs.map((p) => p.index));
  const abs = Math.abs(r);
  const strength = abs < 0.2 ? "sem relação clara" : abs < 0.4 ? "fraca" : abs < 0.6 ? "moderada" : "forte";
  const goal = goalHours * 60;
  const rested = pairs.filter((p) => p.minutes >= goal).map((p) => p.index);
  const short = pairs.filter((p) => p.minutes < goal).map((p) => p.index);
  const groups = rested.length >= 3 && short.length >= 3;
  const differencePct = groups ? round1((mean(rested) / mean(short) - 1) * 100) : null;
  let text;
  if (abs < 0.2) text = `Não apareceu relação clara entre sono e desempenho nos seus ${pairs.length} treinos.`;
  else if (r > 0) text = `Nos dias em que você dormiu mais, seu desempenho tendeu a ser melhor (relação ${strength}, ${pairs.length} treinos).`;
  else text = `Nos seus ${pairs.length} treinos, dormir mais não veio junto com desempenho melhor (relação ${strength}).`;
  return {
    enough: true, pairs: pairs.length, r: Math.round(r * 100) / 100, strength, direction: abs < 0.2 ? null : r > 0 ? "positiva" : "negativa",
    restedAvg: groups ? round1(mean(rested) * 100) : null, shortAvg: groups ? round1(mean(short) * 100) : null, differencePct,
    text: `${text} Correlação não prova causa.`
  };
}

export function sleepSummary(entries, sessions = [], { goalHours = SLEEP_DEFAULTS.goalHours, ...when } = {}) {
  return {
    last7: averageSleep(entries, { days: 7, ...when }),
    last30: averageSleep(entries, { days: 30, ...when }),
    debt7: sleepDebt(entries, { days: 7, goalHours, ...when }),
    consistency: scheduleConsistency(entries, { days: 14, ...when }),
    trend: sleepTrend(entries, { days: 7, ...when }),
    performance: sleepPerformance(entries, sessions, { goalHours })
  };
}

