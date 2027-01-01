// Relatório do mês: treinos, volume, evolução de força, peso, sono e doses. Regras puras.
//
// monthReport(stores, { year, month, now }) -> {
//   label, sessions, minutes, volume, sets, days,
//   previous: { sessions, volume },            // mês anterior, para comparar
//   strength: [{ id, before, after, gain }],    // até 3 exercícios com maior ganho de 1RM estimado
//   records,                                    // exercícios com 1RM acima de tudo o que veio antes
//   weight: { first, last, change } | null,
//   sleep: { nights, avgMinutes } | null,
//   doses: { expected, taken, percent } | null,
//   rpe: { avg, sets } | null,                  // média do RPE anotado nas séries de trabalho do mês
//   goalsDone: [meta],                          // metas atingidas no mês (doneAt no mês)
//   muscles: [{ group, name, sets }]            // séries por grupo no mês (primário 1, secundário ½), > 0
// }
// Opções extras: `goals` (lista da store goals) e `lookup` (catálogo, para músculos secundários).
import { e1rm, sessionSetCount, sessionVolume, workSets } from "./records.js";
import { addDays, daysInMonth, localDateOf, localTimeOf } from "./calendar.js";
import { occurrencesOn } from "./reminders.js";
import { sleepMinutes } from "./sleep.js";
import { VOLUME_GROUPS } from "./coach.js";
import { goalsDoneBetween } from "./goals.js";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const two = (v) => String(v).padStart(2, "0");
const sessionTime = (s) => s.ended ?? s.started ?? 0;

export function monthRange(year, month) {
  const first = `${year}-${two(month)}-01`;
  const last = `${year}-${two(month)}-${two(daysInMonth(year, month))}`;
  return { first, last, start: new Date(year, month - 1, 1).getTime(), end: new Date(year, month, 1).getTime() };
}

export const monthName = (year, month) => `${MONTHS[month - 1]} de ${year}`;

export function shiftMonth(year, month, delta) {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

function trainingTotals(sessions) {
  let minutes = 0, volume = 0, sets = 0;
  const days = new Set();
  for (const s of sessions) {
    minutes += Math.round((Number(s.seconds) || 0) / 60);
    volume += sessionVolume(s);
    sets += sessionSetCount(s);
    days.add(localDateOf(sessionTime(s)));
  }
  return { sessions: sessions.length, minutes, volume: Math.round(volume), sets, days: days.size };
}

function best1rmOf(sessions, id) {
  let best = 0;
  for (const s of sessions) {
    for (const set of workSets(s, id)) {
      const value = e1rm(Number(set.weight), Number(set.reps));
      if (Number.isFinite(value)) best = Math.max(best, value);
    }
  }
  return best;
}

// RPE médio das séries de trabalho que têm RPE anotado.
function rpeOf(sessions) {
  const values = sessions.flatMap((s) => (s.records || []).flatMap((r) => (r.sets || [])
    .filter((set) => set.kind !== "warmup").map((set) => Number(set.rpe)).filter((v) => v >= 1 && v <= 10)));
  return values.length ? { avg: Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10, sets: values.length } : null;
}

// Séries por grupo muscular (os grupos do treinador): primário conta 1, secundário ½.
function musclesOf(sessions, lookup) {
  const totals = new Map(VOLUME_GROUPS.map(([group]) => [group, 0]));
  for (const s of sessions) {
    for (const record of s.records || []) {
      const sets = (record.sets || []).filter((set) => set.kind !== "warmup").length;
      if (!sets) continue;
      const exercise = lookup?.(record.id);
      const primary = record.primaryMuscles?.length ? record.primaryMuscles : exercise?.primaryMuscles || [];
      const secondary = exercise?.secondaryMuscles || [];
      for (const [group, muscles] of VOLUME_GROUPS) {
        if (primary.some((m) => muscles.includes(m))) totals.set(group, totals.get(group) + sets);
        else if (secondary.some((m) => muscles.includes(m))) totals.set(group, totals.get(group) + sets * 0.5);
      }
    }
  }
  return VOLUME_GROUPS.map(([group, , name]) => ({ group, name, sets: totals.get(group) }))
    .filter((m) => m.sets > 0).sort((a, b) => b.sets - a.sets);
}

export function monthReport({ sessions = [], measurements = [], reminders = [], logs = [], sleep = [], goals = [] }, { year, month, now = Date.now(), lookup } = {}) {
  const range = monthRange(year, month);
  const prevRange = monthRange(...Object.values(shiftMonth(year, month, -1)));
  const inMonth = sessions.filter((s) => sessionTime(s) >= range.start && sessionTime(s) < range.end);
  const before = sessions.filter((s) => sessionTime(s) < range.start);
  const prev = sessions.filter((s) => sessionTime(s) >= prevRange.start && sessionTime(s) < prevRange.end);
  const totals = trainingTotals(inMonth);
  const prevTotals = trainingTotals(prev);

  // Força: 1RM estimado do mês contra o melhor de antes do mês.
  const ids = [...new Set(inMonth.flatMap((s) => (s.records || []).map((r) => r.id)))];
  const strength = [];
  let records = 0;
  for (const id of ids) {
    const after = best1rmOf(inMonth, id);
    const was = best1rmOf(before, id);
    if (!after || !was) continue;
    if (after > was + 1e-9) records++;
    strength.push({ id, before: Math.round(was * 10) / 10, after: Math.round(after * 10) / 10, gain: (after - was) / was });
  }
  strength.sort((a, b) => b.gain - a.gain);

  const weights = measurements.filter((m) => m.date >= range.first && m.date <= range.last && Number(m.weight) > 0);
  const weight = weights.length
    ? { first: Number(weights[0].weight), last: Number(weights.at(-1).weight), change: Math.round((weights.at(-1).weight - weights[0].weight) * 10) / 10 }
    : null;

  const nights = sleep.filter((e) => e.date >= range.first && e.date <= range.last).map(sleepMinutes).filter((m) => m !== null);
  const sleepInfo = nights.length ? { nights: nights.length, avgMinutes: Math.round(nights.reduce((a, b) => a + b, 0) / nights.length) } : null;

  // Doses: as da regra no mês até hoje (dose de antes da criação do lembrete não conta).
  const today = localDateOf(now);
  const nowTime = localTimeOf(now);
  const taken = new Set(logs.filter((l) => l.status === "taken").map((l) => `${l.reminderId}:${l.date}:${l.time}`));
  let expected = 0, done = 0;
  for (const r of reminders) {
    const created = Number.isFinite(r.createdAt) ? localDateOf(r.createdAt) : "";
    for (let date = range.first; date <= range.last && date <= today; date = addDays(date, 1)) {
      if (date < created) continue;
      for (const time of occurrencesOn(r, date)) {
        if (date === today && time > nowTime && !taken.has(`${r.id}:${date}:${time}`)) continue; // ainda não venceu
        expected++;
        if (taken.has(`${r.id}:${date}:${time}`)) done++;
      }
    }
  }
  const doses = expected ? { expected, taken: done, percent: Math.round((done / expected) * 100) } : null;

  return {
    label: monthName(year, month), ...totals,
    previous: { sessions: prevTotals.sessions, volume: prevTotals.volume },
    strength: strength.filter((s) => s.gain > 0).slice(0, 3), records,
    weight, sleep: sleepInfo, doses,
    rpe: rpeOf(inMonth),
    goalsDone: goalsDoneBetween(goals, range.first, range.last),
    muscles: musclesOf(inMonth, lookup)
  };
}
