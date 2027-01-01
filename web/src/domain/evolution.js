// Evolução e resumo de treino. Regras puras: a tela inicial, a conclusão e a página da sessão só mostram.
import { DAY_MS } from "../core/dates.js";
import { e1rm, exerciseTimeline, isBodyweightTimeline, recordsBroken, sessionSetCount, sessionVolume, workSets } from "./records.js";
import { sessionTime, sortDesc } from "./stats.js";

const WINDOW_DAYS = 84; // 12 semanas
const RECENT_DAYS = 30; // exercício parado há mais que isso não aparece
const MIN_SPAN_DAYS = 14;
const MIN_SESSIONS = 3;
const MIN_GAIN = { best1rm: 0.5, maxReps: 1 }; // menos que isso apareceria como "+0 kg"

function evolutionOf(sessions, exerciseId, now) {
  const rows = exerciseTimeline(sessions, exerciseId);
  const kind = isBodyweightTimeline(rows) ? "maxReps" : "best1rm";
  const points = rows.filter((row) => row[kind] > 0 && (kind === "best1rm" || row.bodyweight)).map((row) => ({ time: row.time, value: row[kind] }));
  if (points.length < MIN_SESSIONS) return null;
  const first = points[0];
  const last = points.at(-1);
  const delta = last.value - first.value;
  if (delta < MIN_GAIN[kind] || now - last.time > RECENT_DAYS * DAY_MS || last.time - first.time < MIN_SPAN_DAYS * DAY_MS) return null;
  return { exerciseId, kind, from: first.value, to: last.value, delta, weeks: Math.round((last.time - first.time) / (7 * DAY_MS)), points };
}

// O exercício que mais evoluiu, em proporção, nas últimas 12 semanas. `prefer` (o próximo treino) vem antes dos
// outros. Devolve null quando não há evolução de verdade: a tela não mostra nada em vez de um número fraco.
export function bestEvolution(sessions, { now = Date.now(), prefer = [] } = {}) {
  const recent = sessions.filter((s) => sessionTime(s) >= now - WINDOW_DAYS * DAY_MS && sessionTime(s) <= now);
  const ids = [...new Set(recent.flatMap((s) => (s.records || []).map((r) => r.id)))];
  const all = ids.map((id) => evolutionOf(recent, id, now)).filter(Boolean).sort((a, b) => b.delta / b.from - a.delta / a.from);
  return all.find((e) => prefer.includes(e.exerciseId)) || all[0] || null;
}

// Altura de cada coluna do gráfico em blocos: o menor valor ocupa 1 bloco e o maior deixa um livre em cima.
export function blockChart(points, { columns = 11, rows = 8 } = {}) {
  const last = points.length - 1;
  const shown = points.length <= columns ? points : Array.from({ length: columns }, (_, i) => points[Math.round((i * last) / (columns - 1))]);
  const values = shown.map((point) => point.value);
  const low = Math.min(...values);
  const range = Math.max(...values) - low;
  return values.map((value) => (range ? 1 + Math.round(((value - low) / range) * (rows - 2)) : 1));
}

const sameWorkout = (a, b) => (a.planId && b.planId ? a.planId === b.planId : a.name === b.name);
const RECORD_ORDER = ["maxWeight", "best1rm", "maxReps", "volume"];

const sessionReps = (session) => [...new Set((session.records || []).map((r) => r.id))]
  .flatMap((id) => workSets(session, id))
  .reduce((sum, set) => sum + (Number(set.reps) || 0), 0);

// Números da conclusão: volume, comparação com a última vez do mesmo treino e um recorde por exercício (o mais forte).
// Treino sem carga é medido em repetições; só com aquecimento, não há o que medir (metric: null).
export function workoutSummary(session, sessions) {
  const time = sessionTime(session);
  const before = sortDesc(sessions).filter((s) => s.id !== session.id && sessionTime(s) < time);
  const volume = sessionVolume(session);
  const reps = sessionReps(session);
  const metric = volume > 0 ? "volume" : reps > 0 ? "reps" : null;
  const previous = before.find((s) => sameWorkout(s, session));
  const records = new Map();
  for (const record of recordsBroken(session, before)) {
    const current = records.get(record.exerciseId);
    if (!current || RECORD_ORDER.indexOf(record.kind) < RECORD_ORDER.indexOf(current.kind)) records.set(record.exerciseId, record);
  }
  const diff = metric === "volume" ? volume - sessionVolume(previous || {}) : reps - sessionReps(previous || {});
  const last = previous && metric ? { diff } : null;
  return { volume, reps, metric, sets: sessionSetCount(session), seconds: session.seconds || 0, number: before.length + 1, last, records: [...records.values()] };
}

const SET_SCORE = { maxWeight: (s) => Number(s.weight) || 0, best1rm: (s) => e1rm(s.weight, s.reps), maxReps: (s) => Number(s.reps) || 0 };

// Um item por exercício com uma posição por série de trabalho; true marca a série que fez o recorde.
// Recorde de volume é do exercício inteiro: marca a última série, a que fechou a conta.
export function setBlocks(session, records) {
  const ids = [...new Set((session.records || []).map((r) => r.id))];
  return ids.map((id) => {
    const sets = workSets(session, id);
    const record = records.find((r) => r.exerciseId === id);
    const scores = record && SET_SCORE[record.kind] && sets.map(SET_SCORE[record.kind]);
    const ring = scores ? scores.indexOf(Math.max(...scores)) : record ? sets.length - 1 : -1;
    return { id, sets: sets.map((_, i) => i === ring) };
  }).filter((item) => item.sets.length);
}
