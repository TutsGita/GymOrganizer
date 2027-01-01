import { DAY_MS, localDate, startOfDay, startOfWeek } from "../core/dates.js";
import { sessionVolume } from "./records.js";

export const sessionTime = (s) => s.ended ?? s.started ?? 0;
export const sortDesc = (sessions) => [...sessions].sort((a, b) => sessionTime(b) - sessionTime(a));

export function trainedDays(sessions) {
  const days = new Map();
  for (const s of sessions) { const key = localDate(sessionTime(s)); days.set(key, (days.get(key) || 0) + 1); }
  return days;
}

// Mapa de frequência: N semanas terminando na semana atual, colunas de segunda a domingo.
export function heatmap(sessions, { weeks = 16, now = Date.now() } = {}) {
  const days = trainedDays(sessions);
  const start = startOfWeek(now) - (weeks - 1) * 7 * DAY_MS;
  const cells = [];
  const today = startOfDay(now);
  let total = 0;
  for (let i = 0; i < weeks * 7; i++) {
    const time = new Date(start); time.setDate(time.getDate() + i);
    const t = time.getTime();
    const key = localDate(t);
    const count = t > today ? -1 : days.get(key) || 0;
    if (count > 0) total += count;
    cells.push({ key, count });
  }
  return { cells, total };
}

export function weekDots(sessions, now = Date.now()) {
  const days = trainedDays(sessions);
  const start = startOfWeek(now);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start); d.setDate(d.getDate() + i);
    const key = localDate(d);
    return { key, trained: days.has(key), today: key === localDate(now) };
  });
}

// Treinos e volume dos últimos N dias.
export function lastDays(sessions, { days = 30, now = Date.now() } = {}) {
  const age = (s) => now - sessionTime(s);
  const recent = sessions.filter((s) => age(s) >= 0 && age(s) < days * DAY_MS);
  return { sessions: recent.length, volume: recent.reduce((sum, s) => sum + sessionVolume(s), 0) };
}

export function weeklyVolume(sessions, { weeks = 8, now = Date.now() } = {}) {
  const start = startOfWeek(now);
  return Array.from({ length: weeks }, (_, i) => {
    const from = new Date(start); from.setDate(from.getDate() - (weeks - 1 - i) * 7);
    const to = new Date(from); to.setDate(to.getDate() + 7);
    const volume = sessions.filter((s) => sessionTime(s) >= from.getTime() && sessionTime(s) < to.getTime())
      .reduce((sum, s) => sum + sessionVolume(s), 0);
    return { from: from.getTime(), volume };
  });
}

// Semanas seguidas com pelo menos um treino, contando a atual só se já tiver treino.
export function weekStreak(sessions, now = Date.now()) {
  const weeks = new Set(sessions.map((s) => startOfWeek(sessionTime(s))));
  let cursor = startOfWeek(now);
  if (!weeks.has(cursor)) { const d = new Date(cursor); d.setDate(d.getDate() - 7); cursor = d.getTime(); }
  let streak = 0;
  while (weeks.has(cursor)) { streak++; const d = new Date(cursor); d.setDate(d.getDate() - 7); cursor = d.getTime(); }
  return streak;
}
