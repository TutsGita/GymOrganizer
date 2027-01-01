import { describe, expect, it } from "vitest";
import { lastDays } from "../src/domain/stats.js";
import { bestEvolution, blockChart, setBlocks, workoutSummary } from "../src/domain/evolution.js";

const DAY = 86400000;
const NOW = new Date(2027, 0, 1, 12).getTime();
let n = 0;
const session = (daysAgo, records, extra = {}) => ({
  id: `s${++n}`, name: "Treino A", planId: "a", ended: NOW - daysAgo * DAY, seconds: 3000,
  records: Object.entries(records).map(([id, sets]) => ({ id, sets: sets.map(([weight, reps, kind]) => ({ weight, reps, kind })) })), ...extra
});

describe("lastDays", () => {
  it("no dia 1 conta os últimos 30 dias, não o mês que acabou de começar", () => {
    const list = [session(1, { a: [[50, 10]] }), session(29, { a: [[40, 10]] }), session(31, { a: [[10, 10]] }), session(70, { a: [[10, 10]] })];
    expect(lastDays(list, { now: NOW })).toEqual({ sessions: 2, volume: 900 });
  });
  it("sem treinos devolve zeros", () => expect(lastDays([], { now: NOW })).toEqual({ sessions: 0, volume: 0 }));
});

describe("bestEvolution", () => {
  const squat = [session(60, { squat: [[60, 8]] }), session(30, { squat: [[70, 8]] }), session(2, { squat: [[80, 8]] })];
  it("mostra o exercício que mais evoluiu, com os pontos do gráfico", () => {
    const bench = [session(50, { bench: [[50, 8]] }), session(20, { bench: [[50, 8]] }), session(3, { bench: [[52, 8]] })];
    const e = bestEvolution([...squat, ...bench], { now: NOW });
    expect(e.exerciseId).toBe("squat");
    expect(e.kind).toBe("best1rm");
    expect(e.delta).toBeCloseTo(25.33, 1);
    expect(e.weeks).toBe(8);
    expect(e.points).toHaveLength(3);
  });
  it("prefere os exercícios do próximo treino quando algum deles evoluiu", () => {
    const bench = [session(50, { bench: [[50, 8]] }), session(20, { bench: [[50, 8]] }), session(3, { bench: [[52, 8]] })];
    expect(bestEvolution([...squat, ...bench], { now: NOW, prefer: ["bench"] }).exerciseId).toBe("bench");
  });
  it("sem carga usa repetições", () => {
    const e = bestEvolution([session(40, { flexao: [[0, 10]] }), session(20, { flexao: [[0, 12]] }), session(1, { flexao: [[0, 18]] })], { now: NOW });
    expect(e).toMatchObject({ exerciseId: "flexao", kind: "maxReps", delta: 8 });
  });
  it("não inventa evolução: poucos treinos, período curto ou queda devolvem null", () => {
    expect(bestEvolution(squat.slice(1), { now: NOW })).toBeNull();
    expect(bestEvolution([session(5, { a: [[50, 5]] }), session(3, { a: [[55, 5]] }), session(1, { a: [[60, 5]] })], { now: NOW })).toBeNull();
    expect(bestEvolution([session(60, { a: [[80, 5]] }), session(30, { a: [[70, 5]] }), session(1, { a: [[60, 5]] })], { now: NOW })).toBeNull();
    expect(bestEvolution([], { now: NOW })).toBeNull();
  });
  it("ganho menor que meio quilo não vira \"+0 kg\" na tela", () => {
    expect(bestEvolution([session(60, { a: [[100, 1]] }), session(30, { a: [[100, 1]] }), session(1, { a: [[75.02, 10]] })], { now: NOW })).toBeNull();
  });
  it("exercício parado há mais de 30 dias não aparece", () => {
    expect(bestEvolution([session(80, { a: [[50, 5]] }), session(60, { a: [[60, 5]] }), session(40, { a: [[70, 5]] })], { now: NOW })).toBeNull();
  });
});

describe("workoutSummary", () => {
  it("compara com a última vez da mesma ficha e agrupa recordes por exercício", () => {
    const before = session(7, { squat: [[70, 8], [70, 8]] });
    const other = session(3, { bench: [[50, 10]] }, { name: "Treino B", planId: "b" });
    const now = session(0, { squat: [[20, 10, "warmup"], [80, 8], [80, 8]] });
    const s = workoutSummary(now, [before, other, now]);
    expect(s).toMatchObject({ volume: 1280, sets: 2, seconds: 3000, number: 3, metric: "volume", last: { diff: 160 } });
    expect(s.records).toHaveLength(1);
    expect(s.records[0]).toMatchObject({ exerciseId: "squat", kind: "maxWeight", value: 80, previous: 70 });
  });
  it("treino sem carga compara repetições, não volume zero contra zero", () => {
    const before = session(7, { flexao: [[0, 10], [0, 10]] });
    const now = session(0, { flexao: [[0, 20], [0, 20], [0, 5, "warmup"]] });
    expect(workoutSummary(now, [before, now])).toMatchObject({ volume: 0, reps: 40, metric: "reps", last: { diff: 20 } });
  });
  it("só aquecimento não tem número para comparar", () => {
    const before = session(7, { squat: [[70, 8]] });
    const now = session(0, { squat: [[20, 10, "warmup"]] });
    expect(workoutSummary(now, [before, now])).toMatchObject({ sets: 0, metric: null, last: null });
  });
  it("primeiro treino: sem comparação e sem recorde", () => {
    const first = session(0, { squat: [[60, 8]] });
    expect(workoutSummary(first, [first])).toMatchObject({ number: 1, last: null, records: [] });
  });
  it("não compara com treino posterior ao registrar um treino passado", () => {
    const later = session(1, { squat: [[90, 8]] });
    const past = session(10, { squat: [[60, 8]] });
    expect(workoutSummary(past, [later, past])).toMatchObject({ number: 1, last: null });
  });
});

describe("blockChart", () => {
  const points = (values) => values.map((value, i) => ({ time: i, value }));
  it("o menor valor ocupa um bloco e o maior deixa um bloco livre em cima", () => {
    expect(blockChart(points([60, 70, 80]), { rows: 8 })).toEqual([1, 4, 7]);
  });
  it("valores iguais ficam na mesma altura, sem dividir por zero", () => {
    expect(blockChart(points([50, 50]), { rows: 8 })).toEqual([1, 1]);
  });
  it("com pontos demais, mantém o primeiro e o último", () => {
    const levels = blockChart(points(Array.from({ length: 40 }, (_, i) => i)), { columns: 11, rows: 8 });
    expect(levels).toHaveLength(11);
    expect([levels[0], levels.at(-1)]).toEqual([1, 7]);
  });
});

describe("setBlocks", () => {
  const today = session(0, { squat: [[20, 10, "warmup"], [80, 8], [85, 8], [82, 8]], flexao: [[0, 10], [0, 15]] });
  it("um bloco por série de trabalho e o anel na série do recorde", () => {
    const records = [{ exerciseId: "squat", kind: "maxWeight", value: 85 }, { exerciseId: "flexao", kind: "maxReps", value: 15 }];
    expect(setBlocks(today, records)).toEqual([{ id: "squat", sets: [false, true, false] }, { id: "flexao", sets: [false, true] }]);
  });
  it("1RM marca a série com a melhor estimativa; volume marca a última", () => {
    expect(setBlocks(today, [{ exerciseId: "squat", kind: "best1rm", value: 1 }])[0].sets).toEqual([false, true, false]);
    expect(setBlocks(today, [{ exerciseId: "squat", kind: "volume", value: 1 }])[0].sets).toEqual([false, false, true]);
  });
  it("sem recorde não há anel, e exercício só com aquecimento não aparece", () => {
    const light = session(0, { a: [[20, 10, "warmup"]], b: [[40, 10]] });
    expect(setBlocks(light, [])).toEqual([{ id: "b", sets: [false] }]);
  });
});
