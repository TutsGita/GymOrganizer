import { describe, expect, it } from "vitest";
import * as W from "../src/domain/workout.js";
import { beatsBest, bestsOf, e1rm, exerciseTimeline, recordsBroken, sessionVolume } from "../src/domain/records.js";
import { advanceProgram, nextSlot, resolvePlan } from "../src/domain/programs.js";

const plan = { id: "ficha-1", name: "Treino A", note: "", exercises: [{ id: "Bench", sets: 2, reps: 10, weight: 60 }, { id: "Curl", sets: 1, reps: 12, weight: 15 }] };
const past = [{ id: "s1", profileId: "p", ended: 1000, records: [{ id: "Bench", sets: [{ number: 1, weight: 62.5, reps: 8 }, { number: 2, weight: 60, reps: 9 }] }] }];

describe("recorde durante o treino", () => {
  const bests = (reps) => bestsOf(exerciseTimeline([{ id: "s1", profileId: "p", ended: 1000, records: [{ id: "Calf", sets: [{ number: 1, weight: 60, reps }] }] }], "Calf"));

  it("exercício que só teve séries longas (sem 1RM estimado) não quebra a tela", () => {
    expect(bests(15).best1rm).toBeNull();
    expect(beatsBest({ weight: 60, reps: 15 }, bests(15))).toBe(false);
    expect(beatsBest({ weight: 62.5, reps: 15 }, bests(15))).toBe(true);
    expect(beatsBest({ weight: 50, reps: 10 }, bests(15))).toBe(false);
  });

  it("compara carga e 1RM estimado, e ignora aquecimento", () => {
    expect(beatsBest({ weight: 60, reps: 10 }, bests(8))).toBe(true);
    expect(beatsBest({ weight: 60, reps: 8 }, bests(8))).toBe(false);
    expect(beatsBest({ weight: 90, reps: 5, kind: "warmup" }, bests(8))).toBe(false);
    expect(beatsBest({ weight: 60, reps: 10 }, bestsOf([]))).toBe(false);
  });
});

describe("treino em andamento", () => {
  it("começa no formato que o app legado entende", () => {
    const active = W.normalizeActive(W.startWorkout(plan, { profileId: "p", rest: 90, now: 0 }));
    expect(active.checked).toEqual([[false, false], [false]]);
    expect(active.log[0].sets).toHaveLength(2);
    expect(active.plan.name).toBe("Treino A");
  });

  it("o ✓ sem digitar usa o valor da última vez e inicia o descanso", () => {
    let active = W.normalizeActive(W.startWorkout(plan, { profileId: "p", rest: 90, now: 0 }));
    const prev = W.previousSets(past, "Bench");
    expect(prev.map((s) => s.weight)).toEqual([62.5, 60]);
    active = W.toggleSet(active, 0, 0, prev, 1000);
    expect(active.log[0].sets[0]).toMatchObject({ weight: 62.5, reps: 8 });
    expect(active.restUntil).toBe(1000 + 90000);
    // Sem histórico, usa a carga da ficha.
    active = W.toggleSet(active, 1, 0, [], 2000);
    expect(active.log[1].sets[0]).toMatchObject({ weight: 15, reps: 12 });
  });

  it("aquecimento não conta no volume nem inicia descanso", () => {
    let active = W.normalizeActive(W.startWorkout(plan, { profileId: "p", rest: 90, now: 0 }));
    active = W.updateSet(active, 0, 0, { kind: "warmup", weight: 40, reps: 10 });
    active = W.toggleSet(active, 0, 0, [], 10);
    expect(active.restUntil).toBe(0);
    expect(W.workoutStats(active).volume).toBe(0);
  });

  it("adiciona, apaga e reordena séries e exercícios", () => {
    let active = W.normalizeActive(W.startWorkout(plan, { profileId: "p", now: 0 }));
    active = W.addSet(active, 1);
    expect(active.plan.exercises[1].sets).toBe(2);
    active = W.removeSet(active, 0, 0);
    expect(active.checked[0]).toHaveLength(1);
    active = W.moveExercise(active, 1, -1);
    expect(active.plan.exercises.map((e) => e.id)).toEqual(["Curl", "Bench"]);
    active = W.addExercise(active, "Squat");
    expect(active.plan.exercises.at(-1)).toMatchObject({ id: "Squat", sets: 3 });
  });

  it("finaliza só com as séries concluídas e detecta recordes", () => {
    let active = W.normalizeActive(W.startWorkout(plan, { profileId: "p", now: 0 }));
    active = W.updateSet(active, 0, 0, { weight: 65, reps: 8 });
    active = W.toggleSet(active, 0, 0, [], 1);
    const session = W.finishWorkout(active, { id: "s2", nameOf: (id) => id, musclesOf: () => ["chest"], note: " bom ", now: 61000 });
    expect(session.records).toHaveLength(1);
    expect(session.records[0].sets).toEqual([{ number: 1, weight: 65, reps: 8 }]);
    expect(session).toMatchObject({ id: "s2", profileId: "p", seconds: 61, note: "bom", sets: 1, total: 3 });
    expect(sessionVolume(session)).toBe(520);
    const broken = recordsBroken(session, past);
    expect(broken.map((r) => r.kind)).toEqual(["maxWeight", "best1rm"]);
    expect(W.planWithTodayLoads(plan, session).exercises[0]).toMatchObject({ weight: 65, reps: 8 });
  });

  it("1RM de Epley", () => {
    expect(e1rm(100, 10)).toBeCloseTo(133.33, 1);
    expect(e1rm(100, 0)).toBe(0);
  });
});

describe("rotinas", () => {
  it("avança a sequência e acha a cópia da ficha do perfil", () => {
    const program = { id: "r", mode: "sequence", slots: ["a", "b"], next: 1 };
    expect(nextSlot(program)).toBe(1);
    expect(advanceProgram(program, { index: 1, slots: ["a", "b"] }).next).toBe(0);
    const plans = [{ id: "a", profileId: "p1" }, { id: "a@p2", profileId: "p2", copiedFrom: "a" }];
    expect(resolvePlan(plans, "a", "p2").id).toBe("a@p2");
    expect(resolvePlan(plans, "a", "p1").id).toBe("a");
  });
});
