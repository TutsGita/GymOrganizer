// Recordes pessoais e 1RM estimado. Regras puras, sem DOM nem banco.
//
// 1RM estimado (0.7):
// - 1 repetição: a própria carga (a fórmula daria 3% a mais sem motivo);
// - 2 a 12 repetições: Epley, carga × (1 + reps ÷ 30);
// - acima de 12: a estimativa fica fraca demais (o erro cresce muito) e a série não entra no 1RM. `e1rmLoose`
//   e `e1rmEstimate` ainda devolvem a conta, marcada como fraca, para quem só precisa de uma ordem de grandeza
//   (intensidade relativa na recuperação, rótulo "~" na tela).
// Exercício sem carga (peso 0): não tem 1RM; o recorde que conta é o de repetições (`maxReps`).
export const E1RM_MAX_REPS = 12;

const epley = (weight, reps) => weight * (1 + reps / 30);

export function e1rm(weight, reps) {
  const w = Number(weight);
  const r = Number(reps);
  if (!(w > 0) || !(r > 0)) return 0;
  if (r === 1) return w;
  if (r > E1RM_MAX_REPS) return 0;
  return epley(w, r);
}

// Mesma conta, sem cortar acima de 12 repetições.
export function e1rmLoose(weight, reps) {
  const w = Number(weight);
  const r = Number(reps);
  if (!(w > 0) || !(r > 0)) return 0;
  return r === 1 ? w : epley(w, r);
}

// { value, weak }: weak = true quando a série passou de 12 repetições (estimativa fraca, fora dos recordes).
export function e1rmEstimate(weight, reps) {
  const r = Number(reps);
  return { value: e1rmLoose(weight, reps), weak: r > E1RM_MAX_REPS };
}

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
// best1rm: só séries de até 12 reps (0 se nenhuma); weak1rm: a melhor estimativa fraca (acima de 12 reps), só
// quando best1rm é 0. bodyweight: todas as séries sem carga. totalReps: soma das repetições (gráfico de reps).
export function exerciseTimeline(sessions, exerciseId) {
  return sessions
    .map((session) => ({ session, sets: workSets(session, exerciseId) }))
    .filter((row) => row.sets.length)
    .sort((a, b) => sessionTime(a.session) - sessionTime(b.session))
    .map(({ session, sets }) => {
      const maxWeight = Math.max(...sets.map((s) => Number(s.weight)));
      const best1rm = Math.max(...sets.map((s) => e1rm(s.weight, s.reps)));
      return {
        session, sets, time: sessionTime(session),
        maxWeight,
        best1rm,
        weak1rm: best1rm > 0 ? 0 : Math.max(...sets.map((s) => e1rmLoose(s.weight, s.reps))),
        volume: setVolume(sets),
        maxReps: Math.max(...sets.map((s) => Number(s.reps))),
        totalReps: sets.reduce((sum, s) => sum + (Number(s.reps) || 0), 0),
        bodyweight: !(maxWeight > 0)
      };
    });
}

// Melhor de cada métrica. Valor 0 não vira recorde (1RM de série longa, carga de exercício sem carga).
export function bestsOf(timeline) {
  const best = { maxWeight: null, best1rm: null, volume: null, maxReps: null, totalReps: null };
  for (const row of timeline) {
    for (const key of Object.keys(best)) {
      const value = row[key];
      if (!(value > 0)) continue;
      if (!best[key] || value > best[key].value) best[key] = { value, time: row.time, sessionId: row.session.id };
    }
  }
  return best;
}

// A série do treino em andamento passa o melhor anterior? `best1rm` é null para quem só fez séries longas
// (acima do limite do 1RM estimado): aí só a carga conta.
export function beatsBest(entry, best) {
  if (!best?.maxWeight || entry.kind === "warmup") return false;
  const weight = Number(entry.weight) || 0;
  const reps = Number(entry.reps) || 0;
  if (reps <= 0) return false;
  if (weight > best.maxWeight.value + 1e-9) return true;
  return Boolean(best.best1rm) && e1rm(weight, reps) > best.best1rm.value + 1e-9;
}

export const RECORD_LABELS = { maxWeight: "Maior carga", best1rm: "Melhor 1RM", volume: "Maior volume", maxReps: "Mais repetições" };

// Exercício tratado como "sem carga" quando as últimas sessões foram todas com peso 0.
export function isBodyweightTimeline(timeline, last = 3) {
  const recent = timeline.slice(-last);
  return recent.length > 0 && recent.every((row) => row.bodyweight);
}

// Recordes que uma sessão bateu em relação às sessões anteriores do mesmo perfil.
// A primeira vez que um exercício aparece não conta como recorde. Uma métrica sem valor anterior (ex.: 1RM de
// quem só fez séries longas) também não. Sem carga (peso 0): conta o recorde de repetições numa série
// (`maxReps`), comparado só com as sessões anteriores também sem carga.
export function recordsBroken(session, previousSessions) {
  const out = [];
  const ids = [...new Set((session.records || []).map((r) => r.id))];
  for (const id of ids) {
    const timeline = exerciseTimeline(previousSessions, id);
    if (!timeline.length) continue;
    const [now] = exerciseTimeline([session], id);
    if (!now) continue;
    if (now.bodyweight) {
      const before = bestsOf(timeline.filter((row) => row.bodyweight));
      if (before.maxReps && now.maxReps > before.maxReps.value) out.push({ exerciseId: id, kind: "maxReps", value: now.maxReps, previous: before.maxReps.value });
      continue;
    }
    const before = bestsOf(timeline);
    for (const key of ["maxWeight", "best1rm", "volume"]) {
      if (before[key] && now[key] > before[key].value + 1e-9) out.push({ exerciseId: id, kind: key, value: now[key], previous: before[key].value });
    }
  }
  return out;
}
