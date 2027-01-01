// Treinador inteligente: dicas 100% offline e determinísticas a partir dos dados do perfil.
//
// API (detalhes, regras e exemplos em web/docs-domain.md):
//   analyze(context) -> [{ id, kind, severity: "aviso" | "destaque" | "info", title, text, action?, evidence }]
//   loadIncrement(exercício, carga) -> kg a somar
//   dailyProtein(wellness) -> Map("AAAA-MM-DD" -> gramas)
//
// context = {
//   now,                // epoch ms (padrão Date.now(); passe fixo para resultados reproduzíveis)
//   profileId,          // filtra sessões/medidas/etc. por perfil (opcional se já vierem filtradas)
//   sessions, plans, measurements, reminders, reminderLog, sleep, mesocycles,
//   wellness,           // objeto `data` da store wellness do perfil (meals, nutritionGoal, ...)
//   lookup(id),         // exercício do catálogo (músculos secundários, equipamento)
//   nameOf(id, nome),   // nome em português do exercício (opcional)
//   goals: { sleepHours = 8, proteinGrams, weight: "lose" | "gain" | "muscle" | "maintain" },
//   dismissed,          // ids dispensados: array/Set de ids, ou { id: epoch até quando fica oculto }
//   limit               // máximo de dicas (padrão: todas)
// }
//
// Ordem: "aviso" primeiro, depois "destaque", depois "info"; dentro da mesma severidade, na ordem das regras
// abaixo; empate pelo id. O id é estável por regra + alvo (ex.: "carga:Barbell_Squat"), para a UI dispensar.
//
// Regras e limiares (COACH_THRESHOLDS):
//  1. carga:<exercício> (destaque) — nas 2 últimas sessões do exercício (a última há no máximo 21 dias),
//     TODAS as séries de trabalho (sem aquecimento e sem drop) chegaram ao topo da faixa da ficha usada em
//     cada sessão (target.repsMax, repsMax ou reps; a ficha da sessão pelo planId/mesocycleId, senão pelo
//     nome, senão a primeira que tem o exercício) e a carga não caiu. Sugere loadIncrement(). Com RPE
//     registrado ≤ 7 em todas as séries, basta 1 sessão no topo. Com RPE ≥ 9,5 nas 2 últimas sessões, não
//     sobe (vira rpe:<exercício>, info, e conta para o deload). Exercício sem carga (peso 0): topo = 12 reps
//     (ou a faixa, se maior); ao chegar, sugere acrescentar carga e voltar a 8. Máximo 3 dicas.
//     reps-baixas:<exercício> (info) — nas 2 últimas sessões, metade ou mais das séries abaixo do mínimo da
//     faixa (repsMin): sugere reduzir a carga. Máximo 3.
//     volume:<grupo> — séries semanais por grupo (média de 14 dias; primário = 1, secundário = ½), com 4+
//     treinos no período: abaixo de 10 (info, só se o grupo foi treinado) ou acima de 20 (aviso). Máximo 3.
//     frequencia:<grupo> (info) — grupo treinado como primário em só 1 dia por semana nas 2 últimas semanas,
//     com 4+ treinos no período: sugere 2× por semana. Máximo 2.
//  2. equilibrio:empurrar-puxar — 28 dias, 20+ séries de tronco: empurrar ÷ puxar > 1,5 (aviso) ou < 0,67
//     (info). Empurrar = primário peito/ombros/tríceps; puxar = dorsais/costas/bíceps.
//     equilibrio:superior-inferior — 28 dias, 20+ séries: pernas < 25% (aviso) ou superiores < 25% (info).
//     negligenciado:<grupo> (info) — com 6+ sessões em 28 dias, grupo-chave (peito, costas, ombros,
//     quadríceps, posteriores, glúteos) sem nenhuma série, nem como secundário. Máximo 3.
//  3. forca:<exercício> — exercícios principais (até 5, 4+ sessões em 56 dias, 21+ dias entre a 1ª e a última):
//     inclinação da reta do 1RM estimado ≥ +1%/semana (destaque) ou ≤ −1,5%/semana (aviso).
//  4. plato:<exercício> (info) — 3+ sessões nos últimos 28 dias e 2+ nos 28 anteriores, e o melhor 1RM recente
//     não passou o anterior em mais de 1% (fora os que já estão em queda).
//     deload (aviso) — 2+ exercícios principais em platô ou queda, ou 1+ com 8+ semanas seguidas de treino.
//     Não aparece com um mesociclo ativo (ele já tem deload).
//  5. peso:tendencia — 3+ pesagens em 28 dias cobrindo 14+ dias; reta de kg/semana comparada com a meta
//     (nutritionGoal.type da nutrição ou goals.weight). Perder: até −1% do peso/semana é o ritmo (destaque);
//     mais rápido = aviso. Ganhar: +0,1% a +0,75%/semana (massa muscular: +0,5%) = destaque; acima = aviso.
//     Sem meta ou manutenção: variação ≥ 0,5 kg/semana = info (≥ 1%/semana na manutenção = aviso).
//  6. proteina:queda (aviso) — média dos dias registrados nos últimos 7 dias (3+ dias) < 80% da média de 28 dias
//     (10+ dias). proteina:meta — média de 7 dias < 90% da meta (goals.proteinGrams ou wellness.proteinGoal:
//     aviso) ou da referência mínima de 0,8 g/kg do último peso, a mesma do app anterior (info).
//  7. sono:curto (aviso) — 4+ noites registradas em 7 dias e 3+ delas com 1 h ou mais abaixo da meta.
//     sono:qualidade (aviso) — mesma janela, nota média ≤ 2,5.
//  8. adesao:<lembrete> — lembrete ativo com 5+ doses esperadas em 14 dias e adesão < 70%: aviso para remédio,
//     info para suplemento. Nunca sugere mudar dose.
//  9. inatividade — 7+ dias sem treinar (info) ou 14+ (aviso). primeiro-treino (info) — nenhum treino ainda.
//
// Textos de saúde, peso, sono e remédio trazem cautela e nunca prescrevem doses.
import { e1rm } from "./records.js";
import { MUSCLE_SECTIONS } from "./muscles.js";
import { weekStreak } from "./stats.js";
import { adherence } from "./reminders.js";
import { nightsIn, formatDuration } from "./sleep.js";
import { addDays, dayNumber, localDateOf } from "./calendar.js";

export const COACH_THRESHOLDS = {
  load: { sessions: 2, maxAgeDays: 21, maxTips: 3, easyRpe: 7, hardRpe: 9.5, bodyweightTop: 12, bodyweightBase: 8 },
  lowReps: { sessions: 2, maxAgeDays: 21, share: 0.5, maxTips: 3 },
  volume: { days: 14, minSessions: 4, low: 10, high: 20, maxTips: 3 },
  frequency: { days: 14, minSessions: 4, maxDaysPerWeek: 1, maxTips: 2 },
  balance: { days: 28, minSets: 20, pushPullHigh: 1.5, pushPullLow: 0.67, minShare: 0.25 },
  neglected: { days: 28, minSessions: 6, maxTips: 3 },
  strength: { days: 56, minSessions: 4, minSpanDays: 21, topExercises: 5, risePctWeek: 1, dropPctWeek: -1.5 },
  plateau: { recentDays: 28, priorDays: 28, minRecent: 3, minPrior: 2, minGainPct: 1 },
  deload: { stalled: 2, streakWeeks: 8 },
  weight: { days: 28, minPoints: 3, minSpanDays: 14, losePctMax: 1, losePctMin: 0.25, gainPctMin: 0.1, gainPctMax: 0.75, musclePctMax: 0.5, changeKg: 0.5, maintainPct: 1 },
  protein: { shortDays: 7, longDays: 28, minShortDays: 3, minLongDays: 10, dropRatio: 0.8, goalRatio: 0.9, referenceGPerKg: 0.8 },
  sleep: { days: 7, minNights: 4, shortNights: 3, marginMinutes: 60, lowQuality: 2.5, goalHours: 8 },
  adherence: { days: 14, minExpected: 5, low: 0.7 },
  inactivity: { infoDays: 7, warnDays: 14 }
};

const SEVERITY_ORDER = { aviso: 0, destaque: 1, info: 2 };
const RULE_ORDER = ["carga", "rpe", "reps-baixas", "volume", "frequencia", "equilibrio", "negligenciado", "forca", "plato", "deload", "peso", "proteina", "sono", "adesao", "inatividade", "primeiro-treino"];
const DAY_MS = 86_400_000;
const PUSH = new Set(["chest", "shoulders", "triceps"]);
const PULL = new Set(["lats", "middle back", "biceps"]);
const UPPER = new Set(MUSCLE_SECTIONS.Superiores);
const LOWER = new Set(MUSCLE_SECTIONS.Inferiores);
const KEY_GROUPS = [
  ["chest", ["chest"], "peito"], ["back", ["lats", "middle back"], "costas"], ["shoulders", ["shoulders"], "ombros"],
  ["quadriceps", ["quadriceps"], "quadríceps"], ["hamstrings", ["hamstrings"], "posteriores da coxa"], ["glutes", ["glutes"], "glúteos"]
];
const LOWER_BODY = new Set(["quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"]);
// Grupos do volume semanal e da frequência (chave, músculos do catálogo, nome).
export const VOLUME_GROUPS = [
  ["chest", ["chest"], "peito"], ["back", ["lats", "middle back"], "costas"], ["shoulders", ["shoulders"], "ombros"],
  ["biceps", ["biceps"], "bíceps"], ["triceps", ["triceps"], "tríceps"], ["quadriceps", ["quadriceps"], "quadríceps"],
  ["hamstrings", ["hamstrings"], "posteriores da coxa"], ["glutes", ["glutes"], "glúteos"], ["calves", ["calves"], "panturrilhas"]
];

const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const kg = (value) => `${nf1.format(value)} kg`;
const signed = (value, digits = 1) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${(digits ? nf1 : nf0).format(Math.abs(value))}`;
const sessionTime = (session) => session.ended ?? session.started ?? 0;
const isWork = (set) => set && set.kind !== "warmup";
// Séries que contam para a regra de carga: sem aquecimento e sem drop (a drop é feita já cansada).
const isLoadSet = (set) => isWork(set) && set.kind !== "drop";
const rpeOf = (set) => { const v = Number(set?.rpe); return v >= 1 && v <= 10 ? v : null; };
const mean = (values) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null);
const roundHalf = (value) => Math.round(value * 2) / 2;

// Reta de mínimos quadrados: { slope, intercept, meanY } com x em dias. Também usada pelas metas (goals.js).
export function regression(points) {
  const mx = mean(points.map((p) => p.x));
  const my = mean(points.map((p) => p.y));
  let num = 0, den = 0;
  for (const p of points) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
  const slope = den === 0 ? 0 : num / den;
  return { slope, intercept: my - slope * mx, meanY: my };
}

// Incremento realista de carga (kg): halteres 2, kettlebell 4, barra 5 em exercício de pernas a partir de
// 40 kg e 2,5 no resto, máquina/polia 5 a partir de 50 kg e 2,5 abaixo. Nunca mais que 10% da carga atual
// (mínimo 1 kg), arredondado a 0,5 kg.
export function loadIncrement(exercise, weight) {
  const equipment = exercise?.equipment;
  const lower = (exercise?.primaryMuscles || []).some((m) => LOWER_BODY.has(m));
  let step;
  if (equipment === "dumbbell") step = 2;
  else if (equipment === "kettlebells") step = 4;
  else if (equipment === "barbell" || equipment === "e-z curl bar") step = lower && weight >= 40 ? 5 : 2.5;
  else step = weight >= 50 ? 5 : 2.5;
  return Math.max(1, Math.min(step, roundHalf(weight * 0.1)));
}

// Proteína (g) por dia a partir de wellness.meals: Σ proteína por 100 g × porção ÷ 100. Dias sem nenhum
// alimento com proteína informada ficam de fora (não viram zero).
export function dailyProtein(wellness) {
  const out = new Map();
  for (const [date, foods] of Object.entries(wellness?.meals || {})) {
    if (!Array.isArray(foods)) continue;
    let total = 0, known = 0;
    for (const food of foods) {
      const protein = Number(food?.protein);
      const portion = Number(food?.portion);
      if (food?.protein === null || food?.protein === undefined || !Number.isFinite(protein) || !Number.isFinite(portion)) continue;
      total += (protein * portion) / 100;
      known++;
    }
    if (known) out.set(date, total);
  }
  return out;
}

function isDismissed(dismissed, id, now) {
  if (!dismissed) return false;
  if (dismissed instanceof Set) return dismissed.has(id);
  if (Array.isArray(dismissed)) return dismissed.includes(id);
  if (typeof dismissed === "object" && Object.hasOwn(dismissed, id)) {
    const until = dismissed[id];
    return until === true || !Number.isFinite(until) || now < until;
  }
  return false;
}

// --- regras --------------------------------------------------------------------------------------------

function exerciseRows(sessions, exerciseId) {
  return sessions
    .map((session) => ({ session, sets: (session.records || []).filter((r) => r.id === exerciseId).flatMap((r) => (r.sets || []).filter(isWork)) }))
    .filter((row) => row.sets.length)
    .map((row) => ({ ...row, time: sessionTime(row.session), best: Math.max(...row.sets.map((s) => e1rm(Number(s.weight) || 0, Number(s.reps) || 0))) }));
}

// Ficha usada numa sessão: a cópia da semana do mesociclo, a ficha gravada (planId), a de mesmo nome ou,
// por último, a primeira ficha que tem o exercício.
function planItemFor(ctx, session, exerciseId) {
  const has = (plan) => (plan?.exercises || []).find((item) => item.id === exerciseId);
  const candidates = [];
  if (session.mesocycleId) candidates.push(ctx.plans.find((p) => p.mesocycleId === session.mesocycleId && (!session.planId || p.sourcePlanId === session.planId) && has(p)));
  if (session.planId) candidates.push(ctx.plans.find((p) => p.id === session.planId && has(p)));
  candidates.push(ctx.plans.find((p) => !p.generated && p.name === session.name && has(p)));
  candidates.push(ctx.plans.find((p) => !p.generated && has(p)));
  for (const plan of candidates) if (plan) return has(plan);
  return null;
}

const rangeOf = (item) => {
  if (!item) return { top: null, bottom: null };
  const top = Number(item.target?.repsMax ?? item.repsMax ?? item.reps);
  const bottom = Number(item.target?.repsMin ?? item.repsMin);
  return { top: top > 0 ? top : null, bottom: bottom > 0 ? bottom : null };
};

// Linhas do exercício (sessões em ordem) com as séries da regra de carga e a faixa da ficha daquela sessão.
function loadRows(ctx, id) {
  return ctx.sessions
    .filter((s) => sessionTime(s) <= ctx.now)
    .map((session) => ({ session, sets: (session.records || []).filter((r) => r.id === id).flatMap((r) => (r.sets || []).filter(isLoadSet)) }))
    .filter((row) => row.sets.length)
    .sort((a, b) => sessionTime(a.session) - sessionTime(b.session))
    .map((row) => ({ ...row, time: sessionTime(row.session), weight: Math.max(...row.sets.map((s) => Number(s.weight) || 0)), ...rangeOf(planItemFor(ctx, row.session, id)) }));
}

function loadRule(ctx) {
  const T = COACH_THRESHOLDS.load;
  const L = COACH_THRESHOLDS.lowReps;
  const ids = new Set(ctx.plans.flatMap((plan) => (plan.exercises || []).map((item) => item.id)));
  const tips = [];
  const lowTips = [];
  const rpeTips = [];
  for (const id of ids) {
    const rows = loadRows(ctx, id);
    if (!rows.length || ctx.now - rows.at(-1).time > T.maxAgeDays * DAY_MS) continue;
    const latest = rows.at(-1);
    const name = ctx.nameOf(id, latest.session.records.find((r) => r.id === id)?.name);
    const bodyweight = latest.weight <= 0;
    const topOf = (row) => (bodyweight ? Math.max(T.bodyweightTop, row.top || 0) : row.top);
    const atTop = (row) => topOf(row) > 0 && row.sets.every((s) => Number(s.reps) >= topOf(row));
    const last = rows.slice(-T.sessions);
    const weights = last.map((row) => row.weight);
    const steady = !weights.some((w, i) => i > 0 && w < weights[i - 1]);
    const rpes = (row) => row.sets.map(rpeOf);
    const hard = (row) => rpes(row).some((v) => v !== null && v >= T.hardRpe);
    const easy = (row) => rpes(row).every((v) => v !== null && v <= T.easyRpe);

    // RPE no limite nas 2 últimas sessões: segura a carga.
    if (last.length >= T.sessions && last.every(hard)) {
      rpeTips.push({
        id: `rpe:${id}`, kind: "rpe", severity: "info",
        title: `Esforço no limite: ${name}`,
        text: `RPE 9,5 ou mais nos ${T.sessions} últimos treinos. Mantenha a carga por enquanto; se continuar assim, faça uma semana mais leve.`,
        action: { type: "deload" },
        evidence: { exerciseId: id, rpe: last.map((row) => Math.max(...rpes(row).filter((v) => v !== null))), sessionIds: last.map((r) => r.session.id) }
      });
      continue;
    }

    const twoAtTop = last.length >= T.sessions && last.every(atTop) && steady;
    const oneEasy = !twoAtTop && !bodyweight && atTop(latest) && easy(latest);
    if ((twoAtTop || oneEasy) && (bodyweight || latest.weight > 0)) {
      const top = topOf(latest);
      const evidence = { targetReps: top, weight: latest.weight, sessionIds: (oneEasy ? [latest] : last).map((r) => r.session.id), reps: (oneEasy ? [latest] : last).map((r) => r.sets.map((s) => Number(s.reps))), bodyweight, earlyByRpe: oneEasy };
      if (bodyweight) {
        tips.push({ time: latest.time, tip: {
          id: `carga:${id}`, kind: "carga", severity: "destaque",
          title: `Hora de acrescentar carga: ${name}`,
          text: `Você fez ${top}+ repetições em todas as séries nos dois últimos treinos. Acrescente um pouco de carga (colete, mochila ou halter) e volte a ${T.bodyweightBase} repetições; depois suba de novo até ${top}.`,
          action: { type: "increase-load", exerciseId: id, from: 0, to: null },
          evidence
        } });
        continue;
      }
      const step = loadIncrement(ctx.lookup?.(id), latest.weight);
      tips.push({ time: latest.time, tip: {
        id: `carga:${id}`, kind: "carga", severity: "destaque",
        title: `Hora de subir a carga: ${name}`,
        text: oneEasy
          ? `Você fez ${top}+ repetições em todas as séries com ${kg(latest.weight)} e RPE até ${T.easyRpe}: sobrou fôlego. Tente ${kg(latest.weight + step)} na próxima; se a técnica piorar, volte.`
          : `Você fez ${top}+ repetições em todas as séries nos dois últimos treinos com ${kg(latest.weight)}. Tente ${kg(latest.weight + step)} na próxima; se a técnica piorar, volte.`,
        action: { type: "increase-load", exerciseId: id, from: latest.weight, to: latest.weight + step },
        evidence: { ...evidence, increment: step }
      } });
      continue;
    }

    // Repetições abaixo da faixa por 2 sessões: carga alta demais.
    const lastLow = rows.slice(-L.sessions);
    const below = (row) => row.bottom > 0 && row.sets.filter((s) => Number(s.reps) < row.bottom).length >= Math.ceil(row.sets.length * L.share);
    if (!bodyweight && lastLow.length >= L.sessions && lastLow.every(below)) {
      const step = loadIncrement(ctx.lookup?.(id), latest.weight);
      const to = Math.max(0, latest.weight - step);
      lowTips.push({ time: latest.time, tip: {
        id: `reps-baixas:${id}`, kind: "reps-baixas", severity: "info",
        title: `Carga pesada demais: ${name}`,
        text: `Nos ${L.sessions} últimos treinos a maioria das séries ficou abaixo de ${latest.bottom} repetições, o mínimo da faixa. Tente ${kg(to)} e complete a faixa com boa técnica.`,
        action: { type: "decrease-load", exerciseId: id, from: latest.weight, to },
        evidence: { exerciseId: id, repsMin: latest.bottom, weight: latest.weight, reps: lastLow.map((r) => r.sets.map((s) => Number(s.reps))), sessionIds: lastLow.map((r) => r.session.id) }
      } });
    }
  }
  const pick = (list, n) => list.sort((a, b) => b.time - a.time).slice(0, n).map((t) => t.tip);
  return [...pick(tips, T.maxTips), ...pick(lowTips, L.maxTips), ...rpeTips];
}

// Séries semanais por grupo (VOLUME_GROUPS): média dos últimos `days` dias, primário = 1, secundário = ½ (o
// registro conta uma vez por grupo). Também os dias em que cada grupo foi primário.
// -> [{ group, name, muscles, sets (por semana), primarySets, days, low, high, status: "baixo" | "ok" | "alto" | "zero" }]
export function weeklySetsByMuscle(sessions, { now = Date.now(), days = COACH_THRESHOLDS.volume.days, lookup } = {}) {
  const T = COACH_THRESHOLDS.volume;
  const since = now - days * DAY_MS;
  const totals = new Map(VOLUME_GROUPS.map(([group]) => [group, { sets: 0, primarySets: 0, days: new Set() }]));
  for (const session of sessions || []) {
    const time = sessionTime(session);
    if (time < since || time > now) continue;
    const day = localDateOf(time);
    for (const record of session.records || []) {
      const sets = (record.sets || []).filter(isWork).length;
      if (!sets) continue;
      const exercise = lookup?.(record.id);
      const primary = record.primaryMuscles?.length ? record.primaryMuscles : exercise?.primaryMuscles || [];
      const secondary = exercise?.secondaryMuscles || [];
      for (const [group, muscles] of VOLUME_GROUPS) {
        const t = totals.get(group);
        if (primary.some((m) => muscles.includes(m))) { t.sets += sets; t.primarySets += sets; t.days.add(day); }
        else if (secondary.some((m) => muscles.includes(m))) t.sets += sets * 0.5;
      }
    }
  }
  const weeks = days / 7;
  return VOLUME_GROUPS.map(([group, muscles, name]) => {
    const t = totals.get(group);
    const sets = Math.round((t.sets / weeks) * 10) / 10;
    const status = sets <= 0 ? "zero" : sets < T.low ? "baixo" : sets > T.high ? "alto" : "ok";
    return { group, name, muscles, sets, primarySets: t.primarySets, days: t.days.size, perWeek: Math.round((t.days.size / weeks) * 10) / 10, low: T.low, high: T.high, status };
  });
}

function volumeRules(ctx) {
  const V = COACH_THRESHOLDS.volume;
  const F = COACH_THRESHOLDS.frequency;
  const since = ctx.now - V.days * DAY_MS;
  const recent = ctx.sessions.filter((s) => sessionTime(s) >= since && sessionTime(s) <= ctx.now);
  if (recent.length < Math.min(V.minSessions, F.minSessions)) return [];
  // Só com histórico que cubra a janela inteira (senão a média semanal sai baixa sem motivo).
  const first = Math.min(...ctx.sessions.map(sessionTime));
  if (ctx.now - first < (V.days - 1) * DAY_MS) return [];
  const list = weeklySetsByMuscle(ctx.sessions, { now: ctx.now, days: V.days, lookup: ctx.lookup });
  const tips = [];
  if (recent.length >= V.minSessions) {
    const high = list.filter((g) => g.status === "alto").sort((a, b) => b.sets - a.sets).slice(0, V.maxTips);
    const low = list.filter((g) => g.status === "baixo").sort((a, b) => a.sets - b.sets).slice(0, Math.max(0, V.maxTips - high.length));
    for (const g of high) {
      tips.push({ id: `volume:${g.group}`, kind: "volume", severity: "aviso", title: `Volume alto: ${g.name}`, text: `Cerca de ${nf1.format(g.sets)} séries por semana para ${g.name}, acima da faixa de ${V.low} a ${V.high}. Mais que isso costuma atrapalhar a recuperação sem trazer ganho; tire algumas séries.`, action: { type: "deload" }, evidence: { group: g.group, setsPerWeek: g.sets, low: V.low, high: V.high, days: V.days } });
    }
    for (const g of low) {
      tips.push({ id: `volume:${g.group}`, kind: "volume", severity: "info", title: `Pouco volume: ${g.name}`, text: `Cerca de ${nf1.format(g.sets)} séries por semana para ${g.name}. A faixa que costuma dar resultado é de ${V.low} a ${V.high}; acrescente algumas séries.`, action: { type: "add-exercise", muscles: g.muscles }, evidence: { group: g.group, setsPerWeek: g.sets, low: V.low, high: V.high, days: V.days } });
    }
  }
  if (recent.length >= F.minSessions) {
    const weeks = F.days / 7;
    const rare = list.filter((g) => g.days > 0 && g.days <= F.maxDaysPerWeek * weeks && g.primarySets >= 3).sort((a, b) => b.primarySets - a.primarySets).slice(0, F.maxTips);
    for (const g of rare) {
      tips.push({ id: `frequencia:${g.group}`, kind: "frequencia", severity: "info", title: `${g.name[0].toUpperCase()}${g.name.slice(1)} só 1× por semana`, text: `Nas últimas ${weeks} semanas ${g.name} foi treinado em ${g.days} ${g.days === 1 ? "dia" : "dias"}. Dividir as mesmas séries em 2 dias por semana costuma render mais.`, action: { type: "add-exercise", muscles: g.muscles }, evidence: { group: g.group, days: g.days, weeks, primarySets: g.primarySets } });
    }
  }
  return tips;
}

function musclesOf(ctx, record) {
  const exercise = ctx.lookup?.(record.id);
  const primary = record.primaryMuscles?.length ? record.primaryMuscles : exercise?.primaryMuscles || [];
  return { primary, secondary: exercise?.secondaryMuscles || [] };
}

// O registro tem série de trabalho para algum desses músculos (primário ou secundário)?
function touches(ctx, record, muscles) {
  if (!(record.sets || []).some(isWork)) return false;
  const { primary, secondary } = musclesOf(ctx, record);
  return [...primary, ...secondary].some((m) => muscles.includes(m));
}

function balanceRules(ctx) {
  const T = COACH_THRESHOLDS.balance;
  const since = ctx.now - T.days * DAY_MS;
  const recent = ctx.sessions.filter((s) => sessionTime(s) >= since && sessionTime(s) <= ctx.now);
  let push = 0, pull = 0, upper = 0, lower = 0;
  const touched = new Set();
  for (const session of recent) {
    for (const record of session.records || []) {
      const sets = (record.sets || []).filter(isWork).length;
      if (!sets) continue;
      const { primary, secondary } = musclesOf(ctx, record);
      [...primary, ...secondary].forEach((m) => touched.add(m));
      if (primary.some((m) => PUSH.has(m))) push += sets;
      if (primary.some((m) => PULL.has(m))) pull += sets;
      if (primary.some((m) => UPPER.has(m))) upper += sets;
      if (primary.some((m) => LOWER.has(m))) lower += sets;
    }
  }
  const tips = [];
  if (push + pull >= T.minSets) {
    const ratio = pull ? push / pull : Infinity;
    const evidence = { days: T.days, push, pull, ratio: Number.isFinite(ratio) ? Math.round(ratio * 100) / 100 : null };
    if (ratio > T.pushPullHigh) tips.push({ id: "equilibrio:empurrar-puxar", kind: "equilibrio", severity: "aviso", title: "Mais empurrar que puxar", text: `Nos últimos ${T.days} dias foram ${push} séries de empurrar e ${pull} de puxar. Inclua remadas ou puxadas para equilibrar ombros e postura.`, action: { type: "add-exercise", muscles: ["lats", "middle back"] }, evidence });
    else if (ratio < T.pushPullLow) tips.push({ id: "equilibrio:empurrar-puxar", kind: "equilibrio", severity: "info", title: "Mais puxar que empurrar", text: `Nos últimos ${T.days} dias foram ${pull} séries de puxar e ${push} de empurrar. Um supino ou desenvolvimento a mais deixa o treino mais equilibrado.`, action: { type: "add-exercise", muscles: ["chest", "shoulders"] }, evidence });
  }
  if (upper + lower >= T.minSets) {
    const lowerShare = lower / (upper + lower);
    const evidence = { days: T.days, upper, lower, lowerShare: Math.round(lowerShare * 100) / 100 };
    if (lowerShare < T.minShare) tips.push({ id: "equilibrio:superior-inferior", kind: "equilibrio", severity: "aviso", title: "Pernas com pouco volume", text: `Só ${nf0.format(lowerShare * 100)}% das séries dos últimos ${T.days} dias foram de pernas e glúteos. Inclua agachamento, leg press ou stiff.`, action: { type: "add-exercise", muscles: ["quadriceps", "hamstrings", "glutes"] }, evidence });
    else if (1 - lowerShare < T.minShare) tips.push({ id: "equilibrio:superior-inferior", kind: "equilibrio", severity: "info", title: "Tronco com pouco volume", text: `Só ${nf0.format((1 - lowerShare) * 100)}% das séries dos últimos ${T.days} dias foram de tronco e braços.`, action: { type: "add-exercise", muscles: ["chest", "lats", "shoulders"] }, evidence });
  }
  const N = COACH_THRESHOLDS.neglected;
  if (recent.length >= N.minSessions) {
    const missing = KEY_GROUPS.filter(([, muscles]) => !muscles.some((m) => touched.has(m))).slice(0, N.maxTips);
    for (const [group, muscles, label] of missing) {
      const last = [...ctx.sessions].filter((s) => sessionTime(s) <= ctx.now).sort((a, b) => sessionTime(b) - sessionTime(a))
        .find((s) => (s.records || []).some((r) => touches(ctx, r, muscles)));
      tips.push({
        id: `negligenciado:${group}`, kind: "negligenciado", severity: "info",
        title: `${label[0].toUpperCase()}${label.slice(1)} sem treino há ${N.days}+ dias`,
        text: `Nenhuma série trabalhou ${label} nos últimos ${N.days} dias, em ${recent.length} treinos. Que tal incluir um exercício na próxima ficha?`,
        action: { type: "add-exercise", muscles },
        evidence: { days: N.days, sessions: recent.length, lastTrainedAt: last ? sessionTime(last) : null }
      });
    }
  }
  return tips;
}

// Exercícios principais e a análise de força/platô de cada um.
function strengthRules(ctx) {
  const S = COACH_THRESHOLDS.strength;
  const P = COACH_THRESHOLDS.plateau;
  const since = ctx.now - S.days * DAY_MS;
  const window = ctx.sessions.filter((s) => sessionTime(s) >= since && sessionTime(s) <= ctx.now);
  const counts = new Map();
  for (const session of window) {
    for (const id of new Set((session.records || []).filter((r) => (r.sets || []).some(isWork)).map((r) => r.id))) counts.set(id, (counts.get(id) || 0) + 1);
  }
  const main = [...counts].filter(([, n]) => n >= S.minSessions).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, S.topExercises).map(([id]) => id);
  const tips = [];
  let stalled = 0;
  for (const id of main) {
    const rows = exerciseRows(window, id).filter((r) => r.best > 0);
    if (rows.length < S.minSessions) continue;
    const name = ctx.nameOf(id, rows.at(-1).session.records.find((r) => r.id === id)?.name);
    const span = (rows.at(-1).time - rows[0].time) / DAY_MS;
    let falling = false;
    if (span >= S.minSpanDays) {
      const fit = regression(rows.map((r) => ({ x: (r.time - rows[0].time) / DAY_MS, y: r.best })));
      const pctWeek = ((fit.slope * 7) / fit.meanY) * 100;
      const change = fit.slope * span;
      const weeks = Math.max(1, Math.round(span / 7));
      const evidence = { exerciseId: id, sessions: rows.length, weeks, pctPerWeek: Math.round(pctWeek * 10) / 10, change1rm: Math.round(change * 10) / 10, points: rows.map((r) => ({ time: r.time, e1rm: Math.round(r.best * 10) / 10 })) };
      if (pctWeek >= S.risePctWeek) {
        tips.push({ id: `forca:${id}`, kind: "forca", severity: "destaque", title: `Força em alta: ${name}`, text: `Seu 1RM estimado subiu cerca de ${kg(change)} em ${weeks} semanas (${signed(pctWeek)}% por semana). Continue assim.`, evidence });
      } else if (pctWeek <= S.dropPctWeek) {
        falling = true;
        stalled++;
        tips.push({ id: `forca:${id}`, kind: "forca", severity: "aviso", title: `Força em queda: ${name}`, text: `Seu 1RM estimado caiu cerca de ${kg(Math.abs(change))} em ${weeks} semanas. Sono, alimentação e recuperação costumam pesar; uma semana mais leve pode ajudar.`, action: { type: "deload" }, evidence });
      }
    }
    if (falling) continue;
    const recentFrom = ctx.now - P.recentDays * DAY_MS;
    const priorFrom = recentFrom - P.priorDays * DAY_MS;
    const recent = rows.filter((r) => r.time >= recentFrom);
    const prior = rows.filter((r) => r.time >= priorFrom && r.time < recentFrom);
    if (recent.length >= P.minRecent && prior.length >= P.minPrior) {
      const bestRecent = Math.max(...recent.map((r) => r.best));
      const bestPrior = Math.max(...prior.map((r) => r.best));
      if (bestRecent <= bestPrior * (1 + P.minGainPct / 100)) {
        stalled++;
        tips.push({
          id: `plato:${id}`, kind: "plato", severity: "info", title: `Platô: ${name}`,
          text: `Sem evolução do 1RM estimado há ${Math.round(P.recentDays / 7)} semanas (${kg(bestRecent)} agora, ${kg(bestPrior)} antes). Mude a faixa de repetições, troque por uma variação ou programe um deload.`,
          action: { type: "substitute", exerciseId: id },
          evidence: { exerciseId: id, bestRecent: Math.round(bestRecent * 10) / 10, bestPrior: Math.round(bestPrior * 10) / 10, recentSessions: recent.length, priorSessions: prior.length }
        });
      }
    }
  }
  const D = COACH_THRESHOLDS.deload;
  const streak = weekStreak(ctx.sessions.filter((s) => sessionTime(s) <= ctx.now), ctx.now);
  const activeMeso = ctx.mesocycles.some((m) => m.status === "active");
  // Exercícios com RPE no limite repetido também pedem uma semana leve.
  stalled += ctx.hardRpe || 0;
  if (!activeMeso && (stalled >= D.stalled || (stalled >= 1 && streak >= D.streakWeeks))) {
    tips.push({
      id: "deload", kind: "deload", severity: "aviso", title: "Hora de um deload?",
      text: `${stalled} exercício${stalled > 1 ? "s" : ""} principa${stalled > 1 ? "is pararam" : "l parou"} de evoluir ou ${stalled > 1 ? "estão" : "está"} no limite do esforço${streak ? ` e você treina há ${streak} semanas seguidas` : ""}. Uma semana com metade das séries e cargas mais leves ajuda a recuperar e voltar mais forte.`,
      action: { type: "deload" },
      evidence: { stalledExercises: stalled, weekStreak: streak }
    });
  }
  return tips;
}

function weightGoal(ctx) {
  const type = ctx.goals?.weight || ctx.wellness?.nutritionGoal?.type;
  return ["lose", "gain", "muscle", "maintain"].includes(type) ? type : null;
}

function weightRule(ctx) {
  const T = COACH_THRESHOLDS.weight;
  const today = localDateOf(ctx.now);
  const from = addDays(today, -(T.days - 1));
  const points = ctx.measurements
    .filter((m) => Number(m.weight) > 0 && typeof m.date === "string" && m.date >= from && m.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((m) => ({ x: dayNumber(m.date), y: Number(m.weight), date: m.date }));
  if (points.length < T.minPoints || points.at(-1).x - points[0].x < T.minSpanDays) return [];
  const fit = regression(points);
  const perWeek = fit.slope * 7;
  const current = points.at(-1).y;
  const pct = (perWeek / current) * 100;
  const goal = weightGoal(ctx);
  const evidence = { days: T.days, points: points.length, kgPerWeek: Math.round(perWeek * 100) / 100, pctPerWeek: Math.round(pct * 100) / 100, current, goal };
  const rate = `${signed(perWeek, 1)} kg por semana`;
  const caution = "Variações do dia a dia são normais; olhe a tendência.";
  const careful = "Se não for intencional, converse com um profissional de saúde.";
  const tip = (severity, title, text) => [{ id: "peso:tendencia", kind: "peso", severity, title, text, evidence }];
  if (goal === "lose") {
    if (pct <= -T.losePctMax) return tip("aviso", "Perda de peso rápida", `Você está perdendo cerca de ${nf1.format(Math.abs(perWeek))} kg por semana (${nf1.format(Math.abs(pct))}% do peso). Acima de 1% por semana pode custar massa muscular. ${careful}`);
    if (pct <= -T.losePctMin) return tip("destaque", "Perda de peso no ritmo", `Cerca de ${nf1.format(Math.abs(perWeek))} kg por semana, coerente com a meta de perder peso. ${caution}`);
    return tip("info", pct >= T.losePctMin ? "Peso subindo" : "Peso estável", `Sua meta é perder peso, e a tendência das últimas semanas é ${rate}. ${caution}`);
  }
  if (goal === "gain" || goal === "muscle") {
    const max = goal === "muscle" ? T.musclePctMax : T.gainPctMax;
    if (pct >= max) return tip("aviso", "Ganho de peso rápido", `Você está ganhando cerca de ${nf1.format(perWeek)} kg por semana (${nf1.format(pct)}% do peso). Acima de ${nf1.format(max)}% por semana tende a ser mais gordura que músculo. ${caution}`);
    if (pct >= T.gainPctMin) return tip("destaque", "Ganho de peso no ritmo", `Cerca de ${nf1.format(perWeek)} kg por semana, coerente com a meta de ganhar ${goal === "muscle" ? "massa muscular" : "peso"}. ${caution}`);
    return tip("info", "Peso sem subir", `Sua meta é ganhar ${goal === "muscle" ? "massa muscular" : "peso"}, e a tendência das últimas semanas é ${rate}. ${caution}`);
  }
  if (goal === "maintain" && Math.abs(pct) >= T.maintainPct) return tip("aviso", perWeek > 0 ? "Peso subindo rápido" : "Peso caindo rápido", `Sua meta é manter o peso, mas a tendência é ${rate} (${nf1.format(Math.abs(pct))}% do peso). ${careful}`);
  if (Math.abs(perWeek) >= T.changeKg) return tip("info", perWeek > 0 ? "Peso subindo" : "Peso caindo", `Seu peso está mudando ${rate} nas últimas semanas. ${caution}`);
  return [];
}

function proteinRules(ctx) {
  const T = COACH_THRESHOLDS.protein;
  const days = dailyProtein(ctx.wellness);
  const today = localDateOf(ctx.now);
  const within = (n) => { const from = addDays(today, -(n - 1)); return [...days].filter(([d]) => d >= from && d <= today).map(([, g]) => g); };
  const short = within(T.shortDays);
  if (short.length < T.minShortDays) return [];
  const avg7 = mean(short);
  const long = within(T.longDays);
  const tips = [];
  const caution = "Valores aproximados, a partir do que foi registrado.";
  if (long.length >= T.minLongDays) {
    const avg28 = mean(long);
    if (avg7 < avg28 * T.dropRatio) {
      tips.push({ id: "proteina:queda", kind: "proteina", severity: "aviso", title: "Proteína em queda", text: `Média de ${nf0.format(avg7)} g por dia nos últimos 7 dias, contra ${nf0.format(avg28)} g no mês. Proteína ajuda na recuperação do treino. ${caution}`, evidence: { avg7: Math.round(avg7), avg28: Math.round(avg28), days7: short.length, days28: long.length } });
    }
  }
  const userGoal = Number(ctx.goals?.proteinGrams ?? ctx.wellness?.proteinGoal);
  const lastWeight = [...ctx.measurements].filter((m) => Number(m.weight) > 0).sort((a, b) => String(a.date).localeCompare(String(b.date))).at(-1)?.weight;
  const reference = userGoal > 0 ? userGoal : lastWeight ? lastWeight * T.referenceGPerKg : null;
  if (reference && avg7 < reference * T.goalRatio) {
    const own = userGoal > 0;
    tips.push({
      id: "proteina:meta", kind: "proteina", severity: own ? "aviso" : "info",
      title: own ? "Proteína abaixo da sua meta" : "Proteína abaixo da referência",
      text: own
        ? `Média de ${nf0.format(avg7)} g por dia nos últimos 7 dias; sua meta é ${nf0.format(reference)} g. ${caution}`
        : `Média de ${nf0.format(avg7)} g por dia; a referência mínima para ${kg(lastWeight)} é ${nf0.format(reference)} g (0,8 g/kg). Para uma meta individual, fale com um nutricionista.`,
      evidence: { avg7: Math.round(avg7), reference: Math.round(reference), source: own ? "meta" : "referência 0,8 g/kg", days7: short.length }
    });
  }
  return tips;
}

function sleepRules(ctx) {
  const T = COACH_THRESHOLDS.sleep;
  const nights = nightsIn(ctx.sleep, { days: T.days, now: ctx.now });
  if (nights.length < T.minNights) return [];
  const goal = Math.round((ctx.goals?.sleepHours ?? T.goalHours) * 60);
  const shortNights = nights.filter((n) => n.minutes <= goal - T.marginMinutes);
  const avg = mean(nights.map((n) => n.minutes));
  const tips = [];
  if (shortNights.length >= T.shortNights) {
    tips.push({ id: "sono:curto", kind: "sono", severity: "aviso", title: `Sono curto em ${shortNights.length} das últimas ${nights.length} noites`, text: `Média de ${formatDuration(avg)} contra a meta de ${formatDuration(goal)}. Dormir pouco atrapalha a recuperação e a força. Se o cansaço continuar, procure um médico.`, evidence: { nights: nights.length, shortNights: shortNights.length, avgMinutes: Math.round(avg), goalMinutes: goal } });
  }
  const qualities = nights.map((n) => Number(n.quality)).filter((q) => q >= 1 && q <= 5);
  const quality = mean(qualities);
  if (qualities.length >= T.minNights && quality <= T.lowQuality) {
    tips.push({ id: "sono:qualidade", kind: "sono", severity: "aviso", title: "Sono de baixa qualidade", text: `Nota média ${nf1.format(quality)} de 5 na última semana. Horário regular, quarto escuro e menos tela antes de dormir costumam ajudar. Se persistir, procure um médico.`, evidence: { nights: qualities.length, avgQuality: Math.round(quality * 10) / 10 } });
  }
  return tips;
}

function adherenceRules(ctx) {
  const T = COACH_THRESHOLDS.adherence;
  const tips = [];
  for (const reminder of ctx.reminders) {
    if (reminder.active === false) continue;
    const a = adherence(reminder, ctx.reminderLog, T.days, ctx.now);
    if (a.expected < T.minExpected || a.rate === null || a.rate >= T.low) continue;
    const medicine = reminder.kind === "medicine";
    tips.push({
      id: `adesao:${reminder.id}`, kind: "adesao", severity: medicine ? "aviso" : "info",
      title: `Doses sem registro: ${reminder.name}`,
      text: `Você registrou ${a.taken} de ${a.expected} doses nos últimos ${T.days} dias. Se você toma e não marca, use "Tomei" na notificação. `
        + (medicine ? "Se está difícil seguir o horário, converse com seu médico ou farmacêutico; não mude a dose por conta própria." : "Ajuste o horário do lembrete para um momento fixo da sua rotina."),
      action: { type: "open-reminder", reminderId: reminder.id },
      evidence: { ...a }
    });
  }
  return tips;
}

function inactivityRule(ctx) {
  const T = COACH_THRESHOLDS.inactivity;
  const past = ctx.sessions.filter((s) => sessionTime(s) <= ctx.now);
  if (!past.length) {
    return [{ id: "primeiro-treino", kind: "primeiro-treino", severity: "info", title: "Comece seu primeiro treino", text: "Escolha uma ficha e registre as séries. Com alguns treinos, as dicas ficam mais certeiras.", action: { type: "start-workout" }, evidence: { sessions: 0 } }];
  }
  const last = Math.max(...past.map(sessionTime));
  const days = Math.floor((dayNumber(localDateOf(ctx.now)) - dayNumber(localDateOf(last))));
  if (days < T.infoDays) return [];
  return [{
    id: "inatividade", kind: "inatividade", severity: days >= T.warnDays ? "aviso" : "info",
    title: `${days} dias sem treinar`,
    text: days >= T.warnDays ? "Voltar com um treino mais leve, com menos séries e cargas, ajuda a retomar sem dor." : "Um treino curto hoje já ajuda a manter o ritmo.",
    action: { type: "start-workout" },
    evidence: { days, lastSessionAt: last }
  }];
}

// Dicas ordenadas para o perfil. Função pura: o mesmo contexto gera sempre as mesmas dicas.
export function analyze(context = {}) {
  const now = context.now ?? Date.now();
  const mine = (list) => (Array.isArray(list) ? list : []).filter((item) => item && (!context.profileId || (item.profileId || "personal") === context.profileId));
  const ctx = {
    now,
    sessions: mine(context.sessions),
    plans: mine(context.plans),
    measurements: mine(context.measurements),
    reminders: mine(context.reminders),
    reminderLog: mine(context.reminderLog),
    sleep: mine(context.sleep),
    mesocycles: mine(context.mesocycles),
    wellness: context.wellness || {},
    goals: context.goals || {},
    lookup: context.lookup,
    nameOf: (id, fallback) => context.nameOf?.(id, fallback) || fallback || String(id).replace(/_/g, " ")
  };
  const load = loadRule(ctx);
  ctx.hardRpe = load.filter((tip) => tip.kind === "rpe").length;
  const tips = [
    ...load, ...volumeRules(ctx), ...balanceRules(ctx), ...strengthRules(ctx), ...weightRule(ctx),
    ...proteinRules(ctx), ...sleepRules(ctx), ...adherenceRules(ctx), ...inactivityRule(ctx)
  ].filter((tip) => !isDismissed(context.dismissed, tip.id, now));
  tips.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || RULE_ORDER.indexOf(a.kind) - RULE_ORDER.indexOf(b.kind) || a.id.localeCompare(b.id));
  return Number.isInteger(context.limit) ? tips.slice(0, context.limit) : tips;
}
