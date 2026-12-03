// Conquistas e missões semanais sobre o domínio novo (frente C2, 0.7). Funções puras e determinísticas:
// o mesmo conjunto de dados e o mesmo `now` dão sempre o mesmo resultado. Nada é gravado; a tela recalcula.
//
// Conquistas são famílias com degraus (ex.: 1, 10, 25 treinos). Cada degrau alcançado é uma medalha.
// Nível simples: começa em 1 e sobe a cada 3 medalhas. Sem XP nem ligas.
//
// Entradas (todas opcionais, do perfil ativo):
//   sessions, activities (corridas e pedais), sleep, reminders, reminderLog, wellness (água e nutrição),
//   weeklyGoal (treinos por semana, padrão 3), now (epoch).

import { addDays, dayNumber, localDateOf, mondayOf } from "./calendar.js";
import { e1rm, sessionVolume } from "./records.js";
import { occurrencesOn, logId } from "./reminders.js";
import { dayTotals, foodsOn, waterEntries, waterGoalOn, waterSum } from "./nutrition.js";

export const MEDALS_PER_LEVEL = 3;
const HISTORY_DAYS = 400; // janela das contas por dia (doses)

const sessionTime = (s) => s.ended ?? s.started ?? 0;
const activityDay = (a) => String(a?.start || "").slice(0, 10);

// --- Contadores ---

// Semanas (segunda a domingo) com pelo menos `goal` treinos: maior sequência e a atual.
export function goalWeekStreaks(sessions, { goal = 3, now = Date.now() } = {}) {
  const perWeek = new Map();
  for (const s of sessions) {
    const t = sessionTime(s);
    if (!t || t > now) continue;
    const week = mondayOf(localDateOf(t));
    perWeek.set(week, (perWeek.get(week) || 0) + 1);
  }
  const hit = new Set([...perWeek].filter(([, n]) => n >= goal).map(([w]) => w));
  let best = 0;
  for (const week of hit) {
    if (hit.has(addDays(week, -7))) continue; // só começa a contar no início de cada sequência
    let n = 0, w = week;
    while (hit.has(w)) { n++; w = addDays(w, 7); }
    best = Math.max(best, n);
  }
  // Atual: a semana corrente conta se já bateu a meta; senão, a sequência que terminou na semana passada.
  let cursor = mondayOf(localDateOf(now));
  if (!hit.has(cursor)) cursor = addDays(cursor, -7);
  let current = 0;
  while (hit.has(cursor)) { current++; cursor = addDays(cursor, -7); }
  return { best, current, thisWeek: perWeek.get(mondayOf(localDateOf(now))) || 0 };
}

// Recordes: sessões em que o 1RM estimado (ou, sem carga, as repetições numa série) passou o melhor anterior.
export function countRecords(sessions, { now = Date.now() } = {}) {
  const sorted = sessions.filter((s) => sessionTime(s) && sessionTime(s) <= now).sort((a, b) => sessionTime(a) - sessionTime(b));
  const best = new Map();
  let count = 0;
  for (const s of sorted) {
    const seen = new Map();
    for (const r of s.records || []) {
      for (const set of r.sets || []) {
        if (!set || set.kind === "warmup") continue;
        const w = Number(set.weight) || 0, reps = Number(set.reps) || 0;
        if (reps <= 0) continue;
        const key = w > 0 ? `${r.id}:kg` : `${r.id}:reps`;
        const value = w > 0 ? e1rm(w, reps) : reps;
        if (value > 0) seen.set(key, Math.max(seen.get(key) || 0, value));
      }
    }
    for (const [key, value] of seen) {
      const previous = best.get(key);
      if (previous !== undefined && value > previous * 1.0001) count++;
      if (previous === undefined || value > previous) best.set(key, value);
    }
  }
  return count;
}

// Dias em que todas as doses previstas de lembretes ativos foram marcadas como tomadas (só dias passados,
// a partir da criação de cada lembrete). Dias sem dose prevista não contam.
export function perfectDoseDays(reminders, logs, { now = Date.now(), days = HISTORY_DAYS } = {}) {
  const taken = new Set((logs || []).filter((l) => l.status === "taken").map((l) => logId(l.reminderId, l.date, l.time)));
  const today = localDateOf(now);
  const list = (reminders || []).filter((r) => r && r.active !== false);
  const result = [];
  for (let i = days; i >= 1; i--) {
    const date = addDays(today, -i);
    let due = 0, ok = 0;
    for (const r of list) {
      if (r.createdAt && localDateOf(r.createdAt) > date) continue;
      for (const time of occurrencesOn(r, date)) {
        due++;
        if (taken.has(logId(r.id, date, time))) ok++;
      }
    }
    if (due > 0 && ok === due) result.push(date);
  }
  // Hoje conta quando já está tudo tomado.
  let due = 0, ok = 0;
  for (const r of list) for (const time of occurrencesOn(r, today)) { due++; if (taken.has(logId(r.id, today, time))) ok++; }
  if (due > 0 && ok === due) result.push(today);
  return result;
}

export function waterGoalDays(wellness, { now = Date.now() } = {}) {
  const today = localDateOf(now);
  return Object.keys(wellness?.water || {}).filter((day) => dayNumber(day) !== null && day <= today
    && waterSum(waterEntries(wellness, day)) >= waterGoalOn(wellness, day)).sort();
}

export function proteinGoalDays(wellness, { now = Date.now() } = {}) {
  const goal = Number(wellness?.proteinGoal);
  if (!(goal > 0)) return [];
  const today = localDateOf(now);
  return Object.keys(wellness?.meals || {}).filter((day) => dayNumber(day) !== null && day <= today
    && (dayTotals(foodsOn(wellness, day)).protein?.value || 0) >= goal).sort();
}

// --- Conquistas ---

const kgText = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString("pt-BR")} mi kg` : n >= 1000 ? `${(n / 1000).toLocaleString("pt-BR")} mil kg` : `${n} kg`);

// id, grupo, título do degrau, texto, degraus e a unidade do contador.
const FAMILIES = [
  { id: "treinos", group: "Treino", icon: "dumbbell", tiers: [1, 10, 25, 50, 100, 250, 500],
    title: (n) => (n === 1 ? "Primeiro treino" : `${n} treinos`), text: (n) => (n === 1 ? "Conclua um treino." : `Conclua ${n} treinos.`), unit: ["treino", "treinos"] },
  { id: "semanas", group: "Treino", icon: "calendar", tiers: [1, 4, 8, 12, 26, 52],
    title: (n) => (n === 1 ? "Semana na meta" : `${n} semanas seguidas`), text: (n, ctx) => `Treine ${ctx.goal}× por semana${n > 1 ? `, ${n} semanas seguidas` : ""}.`, unit: ["semana", "semanas"] },
  { id: "recordes", group: "Treino", icon: "trophy", tone: "record", tiers: [1, 5, 10, 25, 50, 100],
    title: (n) => (n === 1 ? "Primeiro recorde" : `${n} recordes`), text: (n) => `Supere seu melhor 1RM estimado (ou repetições) ${n === 1 ? "uma vez" : `${n} vezes`}.`, unit: ["recorde", "recordes"] },
  { id: "volume", group: "Treino", icon: "layers", tiers: [10000, 50000, 100000, 250000, 500000, 1000000, 5000000],
    title: (n) => `${kgText(n)} levantados`, text: (n) => `Some ${kgText(n)} de volume (carga × repetições).`, unit: ["kg", "kg"] },
  { id: "atividades", group: "Atividades", icon: "run", tiers: [1, 10, 25, 50, 100],
    title: (n) => (n === 1 ? "Primeira atividade" : `${n} atividades`), text: (n) => `Registre ${n === 1 ? "uma corrida, pedal ou caminhada" : `${n} corridas, pedais ou caminhadas`}.`, unit: ["atividade", "atividades"] },
  { id: "distancia", group: "Atividades", icon: "run", tiers: [10, 50, 100, 250, 500, 1000],
    title: (n) => `${n} km percorridos`, text: (n) => `Some ${n} km em atividades.`, unit: ["km", "km"] },
  { id: "doses", group: "Saúde", icon: "pill", tone: "health", tiers: [1, 7, 30, 100, 365],
    title: (n) => (n === 1 ? "Doses em dia" : `${n} dias com as doses em dia`), text: (n) => `Tome todas as doses dos lembretes em ${n === 1 ? "um dia" : `${n} dias`}.`, unit: ["dia", "dias"] },
  { id: "sono", group: "Saúde", icon: "moon", tone: "health", tiers: [1, 7, 30, 100, 365],
    title: (n) => (n === 1 ? "Primeira noite registrada" : `${n} noites registradas`), text: (n) => `Registre o sono de ${n === 1 ? "uma noite" : `${n} noites`}.`, unit: ["noite", "noites"] },
  { id: "agua", group: "Saúde", icon: "drop", tone: "health", tiers: [1, 7, 30, 100],
    title: (n) => (n === 1 ? "Meta de água" : `${n} dias na meta de água`), text: (n) => `Bata a meta de água em ${n === 1 ? "um dia" : `${n} dias`}.`, unit: ["dia", "dias"] },
  { id: "proteina", group: "Saúde", icon: "food", tone: "health", tiers: [1, 7, 30, 100],
    title: (n) => (n === 1 ? "Meta de proteína" : `${n} dias na meta de proteína`), text: (n) => `Bata a meta de proteína em ${n === 1 ? "um dia" : `${n} dias`}.`, unit: ["dia", "dias"] }
];

export function achievementCounters(input = {}) {
  const now = input.now ?? Date.now();
  const sessions = (input.sessions || []).filter((s) => sessionTime(s) && sessionTime(s) <= now);
  const activities = (input.activities || []).filter((a) => activityDay(a) && activityDay(a) <= localDateOf(now));
  const goal = Math.max(1, Math.round(Number(input.weeklyGoal) || 3));
  const streaks = goalWeekStreaks(sessions, { goal, now });
  return {
    goal,
    streaks,
    treinos: sessions.length,
    semanas: streaks.best,
    recordes: countRecords(sessions, { now }),
    volume: Math.round(sessions.reduce((sum, s) => sum + sessionVolume(s), 0)),
    atividades: activities.length,
    distancia: Math.floor(activities.reduce((sum, a) => sum + (Number(a.km) || 0), 0)),
    doses: perfectDoseDays(input.reminders, input.reminderLog, { now }).length,
    sono: new Set((input.sleep || []).filter((e) => e?.date && e.date <= localDateOf(now)).map((e) => e.date)).size,
    agua: waterGoalDays(input.wellness, { now }).length,
    proteina: proteinGoalDays(input.wellness, { now }).length,
    hasReminders: (input.reminders || []).some((r) => r.active !== false),
    hasProteinGoal: Number(input.wellness?.proteinGoal) > 0
  };
}

// Lista de famílias com o degrau atual e o próximo:
// { id, group, icon, tone, value, earned (medalhas), total, title, text, next, progress (0–1), done, unit }.
export function achievements(input = {}) {
  const counters = achievementCounters(input);
  const ctx = { goal: counters.goal };
  const list = FAMILIES.map((f) => {
    const value = counters[f.id];
    const earned = f.tiers.filter((t) => value >= t).length;
    const done = earned === f.tiers.length;
    const next = done ? f.tiers.at(-1) : f.tiers[earned];
    const prev = earned ? f.tiers[earned - 1] : 0;
    return {
      id: f.id, group: f.group, icon: f.icon, tone: f.tone || "", value, earned, total: f.tiers.length, done,
      title: earned ? f.title(prev) : f.title(f.tiers[0]),
      text: done ? "Todos os degraus alcançados." : f.text(next, ctx),
      next, nextTitle: done ? null : f.title(next),
      progress: done ? 1 : Math.min(1, value / next),
      unit: f.unit,
      locked: earned === 0,
      hint: f.id === "doses" && !counters.hasReminders ? "Crie um lembrete na aba Saúde para contar."
        : f.id === "proteina" && !counters.hasProteinGoal ? "Defina uma meta de proteína em Nutrição para contar." : ""
    };
  });
  const medals = list.reduce((s, a) => s + a.earned, 0);
  const totalMedals = list.reduce((s, a) => s + a.total, 0);
  return { list, medals, totalMedals, level: levelOf(medals), counters };
}

export function levelOf(medals) {
  const level = 1 + Math.floor(medals / MEDALS_PER_LEVEL);
  const into = medals % MEDALS_PER_LEVEL;
  return { level, into, per: MEDALS_PER_LEVEL, toNext: MEDALS_PER_LEVEL - into };
}

// Medalhas novas entre dois resultados de achievements() (para avisar depois de salvar algo).
export function newMedals(before, after) {
  const prev = new Map((before?.list || []).map((a) => [a.id, a.earned]));
  return (after?.list || []).filter((a) => a.earned > (prev.get(a.id) ?? a.earned)).map((a) => a.title);
}

// --- Missões da semana (segunda a domingo) ---

// { week: "AAAA-MM-DD" (segunda), list: [{ id, title, value, target, done }], done, total }.
export function weeklyMissions(input = {}) {
  const now = input.now ?? Date.now();
  const today = localDateOf(now);
  const week = mondayOf(today);
  const inWeek = (day) => day >= week && day <= today;
  const goal = Math.max(1, Math.round(Number(input.weeklyGoal) || 3));
  const sessions = (input.sessions || []).filter((s) => sessionTime(s) && sessionTime(s) <= now);
  const list = [];
  const trained = sessions.filter((s) => inWeek(localDateOf(sessionTime(s)))).length;
  list.push({ id: "treinos", title: `Treinar ${goal}× nesta semana`, value: trained, target: goal, area: "treino" });
  const moved = new Set([
    ...sessions.map((s) => localDateOf(sessionTime(s))),
    ...(input.activities || []).map(activityDay)
  ].filter(inWeek)).size;
  list.push({ id: "dias-ativos", title: "Ficar ativo em 4 dias (treino ou atividade)", value: moved, target: 4, area: "treino" });
  const water = waterGoalDays(input.wellness, { now }).filter(inWeek).length;
  list.push({ id: "agua", title: "Bater a meta de água em 5 dias", value: water, target: 5, area: "saude" });
  const nights = new Set((input.sleep || []).map((e) => e?.date).filter((d) => d && inWeek(d))).size;
  list.push({ id: "sono", title: "Registrar o sono de 5 noites", value: nights, target: 5, area: "saude" });
  if ((input.reminders || []).some((r) => r.active !== false)) {
    const days = perfectDoseDays(input.reminders, input.reminderLog, { now, days: 7 }).filter(inWeek).length;
    list.push({ id: "doses", title: "Tomar todas as doses em 5 dias", value: days, target: 5, area: "saude" });
  }
  if (Number(input.wellness?.proteinGoal) > 0) {
    const days = proteinGoalDays(input.wellness, { now }).filter(inWeek).length;
    list.push({ id: "proteina", title: "Bater a meta de proteína em 4 dias", value: days, target: 4, area: "saude" });
  }
  for (const m of list) { m.value = Math.min(m.value, m.target); m.done = m.value >= m.target; }
  return { week, list, done: list.filter((m) => m.done).length, total: list.length };
}
