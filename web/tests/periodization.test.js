import { describe, expect, it } from "vitest";
import {
  advanceWeek, applyWeek, blockPhases, buildWeekPlan, describeWeek, detectWeek, generateMesocycle, loadPct,
  previousWeek, recentBest1rm, setWeek, validateMesocycleOptions, weekTargets
} from "../src/domain/periodization.js";

const at = (date, time = "18:00") => {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
};
const NOW = at("2026-11-04", "10:00"); // quarta-feira

const CATALOG = {
  Bench: { id: "Bench", equipment: "barbell", mechanic: "compound" },
  Fly: { id: "Fly", equipment: "dumbbell", mechanic: "isolation" },
  Pushups: { id: "Pushups", equipment: "body only", mechanic: "compound" },
  Pushdown: { id: "Pushdown", equipment: "cable", mechanic: "isolation" }
};
const lookup = (id) => CATALOG[id];

const plan = Object.freeze({
  id: "ficha-a", profileId: "personal", name: "Treino A", note: "Peito",
  exercises: Object.freeze([
    Object.freeze({ id: "Bench", sets: 4, reps: 8, weight: 80 }),
    Object.freeze({ id: "Fly", sets: 3, reps: 12, weight: 14 }),
    Object.freeze({ id: "Pushups", sets: 3, reps: 15, weight: 0 }),
    Object.freeze({ id: "Pushdown", sets: 3, reps: 12, weight: 25 })
  ])
});

const sessions = [
  // Melhor supino recente: 100 × 5 -> 1RM 116,7. Sessão antiga (mais de 90 dias) com carga maior é ignorada.
  { id: "s1", profileId: "personal", name: "Treino A", ended: at("2026-10-20"), records: [{ id: "Bench", sets: [{ weight: 100, reps: 5 }, { weight: 60, reps: 10, kind: "warmup" }] }] },
  { id: "s0", profileId: "personal", name: "Treino A", ended: at("2026-06-01"), records: [{ id: "Bench", sets: [{ weight: 130, reps: 3 }] }] },
  { id: "x", profileId: "visita", name: "Treino A", ended: at("2026-10-21"), records: [{ id: "Fly", sets: [{ weight: 40, reps: 10 }] }] }
];

describe("estrutura dos mesociclos", () => {
  it("linear: reps de 12 para 6, RIR de 3 para 1, deload no fim", () => {
    const weeks = buildWeekPlan("linear", 5);
    expect(weeks).toHaveLength(5);
    expect(weeks.map((w) => [w.days[0].repsMin, w.days[0].repsMax, w.days[0].rir])).toEqual([[10, 12, 3], [8, 10, 2], [6, 8, 2], [4, 6, 1], [8, 10, 5]]);
    expect(weeks[4].days[0].pct).toBe(0.6);
    expect(weeks[4]).toMatchObject({ deload: true, phase: "deload" });
    expect(weeks[0].days[0].pct).toBe(loadPct(12, 3));
    expect(loadPct(12, 3)).toBeCloseTo(0.667, 3);
    expect(loadPct(6, 1)).toBeCloseTo(0.811, 3);
  });

  it("ondulatório: três dias por semana (força, hipertrofia, resistência)", () => {
    const weeks = buildWeekPlan("undulating", 4);
    expect(weeks[0].days.map((d) => `${d.label} ${d.repsMin}-${d.repsMax}`)).toEqual(["Força 4-6", "Hipertrofia 8-10", "Resistência 12-15"]);
    expect(weeks.slice(0, 3).map((w) => w.days[0].rir)).toEqual([3, 2, 1]);
    expect(weeks[3].days).toHaveLength(1);
  });

  it("em blocos: acumulação, intensificação, realização e deload", () => {
    expect(blockPhases(3)).toEqual({ accumulation: 1, intensification: 1, realization: 1 });
    expect(blockPhases(5)).toEqual({ accumulation: 2, intensification: 2, realization: 1 });
    expect(blockPhases(7)).toEqual({ accumulation: 3, intensification: 2, realization: 2 });
    expect(buildWeekPlan("block", 6).map((w) => w.phase)).toEqual(["acumulacao", "acumulacao", "intensificacao", "intensificacao", "realizacao", "deload"]);
    const [acc] = buildWeekPlan("block", 4);
    expect(acc.days[0]).toMatchObject({ repsMin: 10, repsMax: 12, setsDelta: 1, rir: 3 });
  });

  it("valida número de semanas e modelo", () => {
    expect(validateMesocycleOptions({ model: "linear", weeks: 8 }).valid).toBe(true);
    expect(validateMesocycleOptions({ weeks: 3 }).errors.weeks).toMatch(/4 a 8 semanas/);
    expect(validateMesocycleOptions({ model: "maluco" }).errors.model).toBeTruthy();
    expect(() => generateMesocycle(plan, { weeks: 9, now: NOW })).toThrow(/4 a 8 semanas/);
    expect(() => generateMesocycle({ ...plan, exercises: [] }, { now: NOW })).toThrow(/não tem exercícios/);
  });
});

describe("geração e alvos", () => {
  const meso = generateMesocycle(plan, { model: "linear", weeks: 5, sessions, now: NOW, lookup, id: "meso-1" });

  it("guarda o 1RM de referência de cada exercício (histórico recente, ficha ou nada)", () => {
    expect(meso).toMatchObject({ id: "meso-1", profileId: "personal", planId: "ficha-a", planName: "Treino A", weeks: 5, deloadWeek: 5, currentWeek: 1, status: "active", startDate: "2026-11-02", createdAt: NOW });
    expect(meso.exercises.map((e) => [e.exerciseId, e.base1rm, e.source])).toEqual([
      ["Bench", 116.7, "histórico"], ["Fly", 19.6, "ficha"], ["Pushups", null, null], ["Pushdown", 35, "ficha"]
    ]);
    expect(recentBest1rm(sessions, "Bench")).toBe(143); // sem limite de data, a sessão antiga ganha
  });

  it("calcula séries, reps, % e carga arredondada ao equipamento", () => {
    const week1 = weekTargets(meso, 1);
    expect(week1[0]).toMatchObject({ exerciseId: "Bench", sets: 4, repsMin: 10, repsMax: 12, reps: 12, rir: 3, rpe: 7, weight: 77.5 });
    expect(week1[1].weight % 2).toBe(0); // halteres de 2 em 2 kg
    expect(week1[2].weight).toBeNull(); // peso corporal
    const week4 = weekTargets(meso, 4);
    expect(week4[0]).toMatchObject({ repsMin: 4, repsMax: 6, rpe: 9, weight: 95 });
    // Isolado não desce de 8 reps.
    expect(week4[3]).toMatchObject({ repsMin: 8, repsMax: 12 });
    const deload = weekTargets(meso, 5);
    expect(deload.map((t) => t.sets)).toEqual([2, 2, 2, 2]);
    expect(deload[0].weight).toBeLessThan(week1[0].weight);
  });

  it("aplica a semana numa cópia, sem mexer na ficha original", () => {
    const before = JSON.stringify(plan);
    const copy = applyWeek({ ...plan, exercises: [...plan.exercises, { id: "Extra", sets: 2, reps: 10, weight: 5 }] }, meso, { week: 2 });
    expect(JSON.stringify(plan)).toBe(before);
    expect(copy).toMatchObject({ id: "ficha-a~meso-1", name: "Treino A · Sem. 2/5", sourcePlanId: "ficha-a", mesocycleId: "meso-1", mesoWeek: 2, generated: true, note: "Peito" });
    expect(copy.exercises[0]).toMatchObject({ id: "Bench", sets: 4, reps: 10, target: { repsMin: 8, repsMax: 10, rir: 2, rpe: 8 } });
    expect(copy.exercises[2]).toMatchObject({ id: "Pushups", weight: 0 }); // sem 1RM, mantém a carga da ficha
    expect(copy.exercises[4]).toEqual({ id: "Extra", sets: 2, reps: 10, weight: 5 }); // fora do mesociclo
    expect(applyWeek(plan, meso, { week: 5 }).name).toBe("Treino A · Sem. 5/5 (deload)");
  });

  it("ondulatório aplica o dia certo e sem RPE quando desligado", () => {
    const dup = generateMesocycle(plan, { model: "undulating", weeks: 4, sessions, now: NOW, lookup, useRpe: false, id: "meso-2" });
    const day2 = applyWeek(plan, dup, { week: 1, day: 1 });
    expect(day2.name).toBe("Treino A · Sem. 1/4 · Hipertrofia");
    expect(day2.exercises[0]).toMatchObject({ reps: 10, target: { repsMin: 8, rpe: null } });
    expect(describeWeek(dup, 1)).toBe("Semana 1 de 4 · Força 4–6 · Hipertrofia 8–10 · Resistência 12–15");
  });

  it("descreve a semana em português", () => {
    expect(describeWeek(meso, 1)).toBe("Semana 1 de 5 · Progressão · 10–12 reps a ~67% do 1RM (RPE 7)");
    expect(describeWeek(meso, 5)).toMatch(/^Semana 5 de 5 · Deload/);
  });
});

describe("navegação e detecção da semana", () => {
  const meso = generateMesocycle(plan, { model: "undulating", weeks: 5, now: NOW, lookup, id: "meso-3" });

  it("avança, volta e encerra", () => {
    expect(previousWeek(meso).currentWeek).toBe(1);
    expect(advanceWeek(meso).currentWeek).toBe(2);
    expect(setWeek(meso, 99).currentWeek).toBe(5);
    expect(advanceWeek(setWeek(meso, 5), { now: 7 })).toMatchObject({ status: "done", finishedAt: 7, currentWeek: 5 });
    expect(previousWeek({ ...setWeek(meso, 5), status: "done" })).toMatchObject({ currentWeek: 4, status: "active" });
  });

  it("conta semanas de calendário com treino desta ficha; semana sem treino não avança", () => {
    const s = (id, date, name = "Treino A", extra = {}) => ({ id, profileId: "personal", name, ended: at(date), records: [], ...extra });
    const done = [
      s("a", "2026-11-03"), s("b", "2026-11-05", "Treino A · Sem. 1/5 · Hipertrofia"), // semana 1
      s("c", "2026-11-10", "Outro treino", { mesocycleId: "meso-3" }),                // semana 2 (pelo id)
      // semana 3 (16 a 22/11): férias
      s("d", "2026-11-24"),                                                           // semana 4 do calendário
      s("e", "2026-11-25", "Treino AB"), s("f", "2026-11-25", "Treino A", { profileId: "visita" }), s("g", "2026-10-30")
    ];
    const now = at("2026-11-26", "08:00");
    expect(detectWeek(meso, done, { now })).toEqual({ week: 3, completedWeeks: 2, sessionsThisWeek: 1, nextDay: 1, calendarWeek: 4, weekStart: "2026-11-23", finished: false });
  });

  it("marca como terminado depois de todas as semanas", () => {
    const short = generateMesocycle(plan, { weeks: 4, now: NOW, id: "meso-4" });
    const done = ["2026-11-03", "2026-11-10", "2026-11-17", "2026-11-24"].map((d, i) => ({ id: `s${i}`, profileId: "personal", name: "Treino A", ended: at(d), records: [] }));
    expect(detectWeek(short, done, { now: at("2026-12-02") })).toMatchObject({ week: 4, completedWeeks: 4, finished: true });
  });
});
