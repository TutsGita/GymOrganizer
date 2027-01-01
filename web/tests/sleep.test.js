import { describe, expect, it } from "vitest";
import {
  averageSleep, circularStats, formatDuration, nightsIn, normalizeSleep, scheduleConsistency, sleepDebt, sleepMinutes,
  sleepPerformance, sleepSummary, sleepTrend, validateSleep
} from "../src/domain/sleep.js";
import { addDays } from "../src/domain/calendar.js";

const TODAY = "2026-12-02";
const night = (date, bedtime, wake, quality = 3, extra = {}) => ({ id: `n-${date}`, profileId: "personal", date, bedtime, wake, quality, ...extra });
const at = (date, time = "18:00") => {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
};

describe("duração", () => {
  it("atravessa a meia-noite", () => {
    expect(sleepMinutes(night(TODAY, "23:30", "07:00"))).toBe(450);
    expect(sleepMinutes(night(TODAY, "01:00", "09:00"))).toBe(480);
    expect(sleepMinutes(night(TODAY, "13:00", "14:30"))).toBe(90);
    expect(sleepMinutes(night(TODAY, "22:00", "22:00"))).toBeNull();
    expect(sleepMinutes(night(TODAY, "24:00", "07:00"))).toBeNull();
    expect(formatDuration(450)).toBe("7 h 30");
    expect(formatDuration(480)).toBe("8 h");
  });
});

describe("médias, dívida e tendência", () => {
  const entries = [
    night("2026-11-20", "23:00", "07:00"), // fora da janela de 7 dias
    night("2026-11-26", "00:00", "06:00", 2, { awakenings: 2 }), // 6 h
    night("2026-11-27", "23:00", "06:00", 3, { awakenings: 0 }), // 7 h
    night("2026-11-30", "22:00", "07:00", 5), // 9 h
    night(TODAY, "23:00", "05:00", 1), // 6 h, mas é substituída abaixo
    night(TODAY, "23:00", "06:00", 4) // 7 h (última da lista vale)
  ];

  it("média dos últimos 7 dias, uma noite por data", () => {
    expect(nightsIn(entries, { days: 7, today: TODAY }).map((n) => [n.date, n.minutes])).toEqual([["2026-11-26", 360], ["2026-11-27", 420], ["2026-11-30", 540], [TODAY, 420]]);
    expect(averageSleep(entries, { days: 7, today: TODAY })).toEqual({ days: 7, nights: 4, minutes: 435, hours: 7.3, quality: 3.5, awakenings: 1 });
    expect(averageSleep(entries, { days: 30, today: TODAY }).nights).toBe(5);
    expect(averageSleep([], { today: TODAY })).toMatchObject({ nights: 0, minutes: null, hours: null });
  });

  it("dívida contra a meta (8 h padrão, configurável)", () => {
    // 8 h: faltaram 2 h + 1 h + 1 h e sobrou 1 h -> 3 h de dívida.
    expect(sleepDebt(entries, { today: TODAY })).toEqual({ days: 7, goalMinutes: 480, nights: 4, minutes: 180, hours: 3, surplusMinutes: 0, nightsBelowGoal: 3 });
    expect(sleepDebt(entries, { today: TODAY, goalHours: 6 })).toMatchObject({ minutes: 0, surplusMinutes: 300, nightsBelowGoal: 0 });
  });

  it("tendência compara com a semana anterior", () => {
    const list = [];
    for (let i = 0; i < 7; i++) list.push(night(addDays(TODAY, -i), "23:00", "07:00")); // 26/11 a 02/12: 8 h
    for (let i = 7; i < 14; i++) list.push(night(addDays(TODAY, -i), "00:30", "07:00")); // 19 a 25/11: 6 h 30
    expect(sleepTrend(list, { today: TODAY })).toEqual({ days: 7, current: 480, previous: 390, deltaMinutes: 90, direction: "subindo", enough: true });
    expect(sleepTrend(list.slice(0, 7), { today: TODAY })).toMatchObject({ enough: false, direction: null });
  });
});

describe("regularidade do horário", () => {
  it("média circular funciona em volta da meia-noite", () => {
    const stats = circularStats([23 * 60 + 30, 30]); // 23:30 e 00:30
    expect(Math.round(stats.mean)).toBe(0);
    expect(Math.round(stats.sd)).toBe(30);
  });

  it("classifica regular, variável e irregular", () => {
    const regular = [night("2026-11-29", "23:00", "07:00"), night("2026-11-30", "23:30", "07:10"), night("2026-12-01", "00:10", "07:20"), night(TODAY, "23:20", "06:50")];
    const r = scheduleConsistency(regular, { today: TODAY });
    expect(r).toMatchObject({ enough: true, nights: 4, label: "regular", wake: "07:05" });
    expect(r.bedtime).toBe("23:30");
    expect(r.score).toBeGreaterThan(80);
    const irregular = [night("2026-11-29", "21:00", "05:00"), night("2026-11-30", "02:00", "10:00"), night("2026-12-01", "23:00", "07:00"), night(TODAY, "04:00", "11:30")];
    expect(scheduleConsistency(irregular, { today: TODAY })).toMatchObject({ label: "irregular" });
    expect(scheduleConsistency(regular.slice(0, 2), { today: TODAY })).toMatchObject({ enough: false, score: null });
  });
});

describe("sono × desempenho", () => {
  // Treino-base, depois dias alternando noite longa (mesma carga do melhor) e curta (10% abaixo).
  const sessions = [{ id: "base", started: at("2026-11-01"), records: [{ id: "Bench", sets: [{ weight: 100, reps: 5 }] }] }];
  const entries = [];
  for (let i = 0; i < 10; i++) {
    const date = `2026-11-${String(3 + i * 2).padStart(2, "0")}`;
    const rested = i % 2 === 0;
    entries.push(night(date, rested ? "22:30" : "01:00", rested ? "07:00" : "06:30"));
    sessions.push({ id: `s${i}`, started: at(date), records: [{ id: "Bench", sets: [{ weight: rested ? 100 : 90, reps: 5 }, { weight: 40, reps: 10, kind: "warmup" }] }] });
  }

  it("calcula a correlação quando há pares suficientes", () => {
    const result = sleepPerformance(entries, sessions);
    expect(result).toMatchObject({ enough: true, pairs: 10, r: 1, strength: "forte", direction: "positiva", restedAvg: 100, shortAvg: 90, differencePct: 11.1 });
    expect(result.text).toMatch(/^Nos dias em que você dormiu mais, seu desempenho tendeu a ser melhor \(relação forte, 10 treinos\)\. Correlação não prova causa\.$/);
  });

  it("não conclui nada com poucos dados", () => {
    const result = sleepPerformance(entries.slice(0, 5), sessions);
    expect(result).toMatchObject({ enough: false, pairs: 5, needed: 8 });
    expect(result.text).toMatch(/5 de 8/);
  });

  it("resumo junta tudo", () => {
    const summary = sleepSummary(entries, sessions, { today: "2026-11-21" });
    expect(Object.keys(summary)).toEqual(["last7", "last30", "debt7", "consistency", "trend", "performance"]);
    expect(summary.performance.enough).toBe(true);
  });
});

describe("validação", () => {
  it("aceita uma noite normal e normaliza", () => {
    const input = { profileId: "personal", date: TODAY, bedtime: "23:30", wake: "07:00", quality: 4, notes: "  acordei cedo ", awakenings: 1 };
    expect(validateSleep(input)).toEqual({ valid: true, errors: {} });
    expect(normalizeSleep(input)).toEqual({ id: `personal:${TODAY}`, profileId: "personal", date: TODAY, bedtime: "23:30", wake: "07:00", quality: 4, awakenings: 1, notes: "acordei cedo" });
  });

  it("explica cada erro em português", () => {
    expect(validateSleep({ date: "2026-02-30", bedtime: "23h", wake: "07:00", quality: 6, awakenings: -1 }).errors).toEqual({
      profileId: "Perfil não informado.", date: "Data inválida.", bedtime: "Horário de dormir inválido. Use HH:MM.",
      quality: "Dê uma nota de 1 a 5.", awakenings: "Informe quantas vezes acordou (0 ou mais)."
    });
    expect(validateSleep({ profileId: "p", date: TODAY, bedtime: "07:00", wake: "07:10", quality: 3 }).errors.wake).toMatch(/depois do de dormir/);
    expect(validateSleep({ profileId: "p", date: TODAY, bedtime: "07:00", wake: "06:00", quality: 3 }).errors.wake).toMatch(/16 horas/);
  });
});
