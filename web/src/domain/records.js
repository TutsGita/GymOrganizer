// Recordes pessoais e 1RM estimado (Epley). Regras puras, sem DOM nem banco.

export const e1rm = (weight, reps) => (reps > 0 ? weight * (1 + reps / 30) : 0);
export const round1 = (value) => Math.round(value * 10) / 10;

const isWork = (set) => set && set.kind !== "warmup";
const sessionTime = (session) => session.ended ?? session.started ?? 0;

// Séries de trabalho (sem aquecimento) de um exercício numa sessão.
export function workSets(session, exerciseId) {
  return (session.records || []).filter((record) => record.id === exerciseId)
    .flatMap((record) => (record.sets || []).filter(isWork))
    .filter((set) => Number.isFinite(Number(set.weight)) && Number.isFinite(Number(set.reps)));
}

export function setVolume(sets) {
  return sets.reduce((sum, set) => sum + Number(set.weight || 0) * Number(set.reps || 0), 0);
}

export function sessionVolume(session) {
  return (session.records || []).reduce((sum, record) => sum + setVolume((record.sets || []).filter(isWork)), 0);
}

export function sessionSetCount(session) {
  return (session.records || []).reduce((sum, record) => sum + (record.sets || []).filter(isWork).length, 0);
}

// Uma linha por sessão em que o exercício apareceu, da mais antiga para a mais nova.
export function exerciseTimeline(sessions, exerciseId) {
  return sessions
    .map((session) => ({ session, sets: workSets(session, exerciseId) }))
    .filter((row) => row.sets.length)
    .sort((a, b) => sessionTime(a.session) - sessionTime(b.session))
    .map(({ session, sets }) => ({
      session, sets, time: sessionTime(session),
      maxWeight: Math.max(...sets.map((s) => Number(s.weight))),
      best1rm: Math.max(...sets.map((s) => e1rm(Number(s.weight), Number(s.reps)))),
      volume: setVolume(sets),
      maxReps: Math.max(...sets.map((s) => Number(s.reps)))
    }));
}

export function bestsOf(timeline) {
  const best = { maxWeight: null, best1rm: null, volume: null, maxReps: null };
  for (const row of timeline) {
    for (const key of Object.keys(best)) {
      if (!best[key] || row[key] > best[key].value) best[key] = { value: row[key], time: row.time, sessionId: row.session.id };
    }
  }
  return best;
}

export const RECORD_LABELS = { maxWeight: "Maior carga", best1rm: "Melhor 1RM", volume: "Maior volume", maxReps: "Mais repetições" };

// Recordes que uma sessão bateu em relação às sessões anteriores do mesmo perfil.
// A primeira vez que um exercício aparece não conta como recorde.
export function recordsBroken(session, previousSessions) {
  const out = [];
  const ids = [...new Set((session.records || []).map((r) => r.id))];
  for (const id of ids) {
    const before = bestsOf(exerciseTimeline(previousSessions, id));
    if (!before.maxWeight) continue;
    const [now] = exerciseTimeline([session], id);
    if (!now) continue;
    for (const key of ["maxWeight", "best1rm", "volume"]) {
      if (now[key] > before[key].value + 1e-9) out.push({ exerciseId: id, kind: key, value: now[key], previous: before[key].value });
    }
  }
  return out;
}
