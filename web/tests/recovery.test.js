import { describe, expect, it } from "vitest";
import { estimateRecovery, intensityFactor, recoveryByMuscle, recoveryState, sessionLoads } from "../src/domain/recovery.js";

const H = 3_600_000;
const T0 = new Date(2026, 11, 1, 18, 0).getTime(); // 01/12/2026 18:00

const CATALOG = {
  Bench: { id: "Bench", primaryMuscles: ["chest"], secondaryMuscles: ["shoulders", "triceps"] },
  Squat: { id: "Squat", primaryMuscles: ["quadriceps"], secondaryMuscles: ["glutes", "hamstrings"] },
  Curl: { id: "Curl", primaryMuscles: ["biceps"], secondaryMuscles: ["forearms"] }
};
const lookup = (id) => CATALOG[id];
const sets = (n, weight, reps, extra = {}) => Array.from({ length: n }, (_, i) => ({ number: i + 1, weight, reps, ...extra }));
const session = (id, time, records, profileId = "personal") => ({ id, profileId, started: time - H, ended: time, records });
const bench = (n = 4, weight = 80, reps = 8, extra) => ({ id: "Bench", primaryMuscles: ["chest"], sets: sets(n, weight, reps, extra) });

describe("recuperação muscular", () => {
  it("sem treino recente, tudo pronto (100%)", () => {
    const list = estimateRecovery([], { now: T0 });
    expect(list).toHaveLength(20);
    expect(list.every((m) => m.recovery === 100 && m.state === "fresca" && m.hoursSince === null && m.readyAt === null)).toBe(true);
  });

  it("4 séries duras de peito: 0% logo após, sobe em linha reta até 90% em 54 h", () => {
    const history = [session("s1", T0, [bench()])];
    const at = (hours) => recoveryByMuscle(estimateRecovery(history, { now: T0 + hours * H, lookup })).get("chest");
    expect(at(0)).toMatchObject({ recovery: 0, state: "fadigada" });
    expect(at(12)).toMatchObject({ recovery: 20, state: "fadigada", hoursSince: 12 });
    expect(at(30)).toMatchObject({ recovery: 50, state: "recuperando" });
    const ready = at(12);
    expect(ready.readyAt).toBe(T0 + 54 * H);
    expect(ready.hoursToReady).toBe(42);
    expect(at(54)).toMatchObject({ recovery: 90, state: "fresca", readyAt: null });
  });

  it("músculos secundários contam meia série", () => {
    const list = recoveryByMuscle(estimateRecovery([session("s1", T0, [bench()])], { now: T0 + 12 * H, lookup }));
    // Ombros: carga 2 -> fadiga 0,5; janela 48 h × 0,667 = 32 h; após 12 h: 0,5 × (1 − 12/32) = 0,3125 -> 68%.
    expect(list.get("shoulders")).toMatchObject({ recovery: 68, state: "recuperando", recentLoad: 2 });
    expect(list.get("triceps").recovery).toBeGreaterThan(list.get("chest").recovery);
    expect(list.get("quadriceps")).toMatchObject({ recovery: 100, hoursSince: null });
  });

  it("sessões próximas acumulam fadiga e atrasam a recuperação", () => {
    const one = [session("s2", T0 + 24 * H, [bench(2)])];
    const two = [session("s1", T0, [bench()]), ...one];
    const now = T0 + 36 * H;
    const single = recoveryByMuscle(estimateRecovery(one, { now, lookup })).get("chest");
    const both = recoveryByMuscle(estimateRecovery(two, { now, lookup })).get("chest");
    expect(both.recovery).toBeLessThan(single.recovery);
    expect(both.readyAt).toBeGreaterThan(single.readyAt);
    expect(both.hoursSince).toBe(12);
    expect(both.recentLoad).toBe(6);
  });

  it("intensidade relativa ao 1RM: séries leves cansam menos que séries no limite", () => {
    const heavy = [session("s1", T0 - 10 * 24 * H, [bench(1, 100, 5)]), session("s2", T0, [bench(3, 100, 5)])];
    const light = [session("s1", T0 - 10 * 24 * H, [bench(1, 100, 5)]), session("s2", T0, [bench(3, 50, 5)])];
    const r = (history) => recoveryByMuscle(estimateRecovery(history, { now: T0 + 6 * H, lookup })).get("chest").recovery;
    expect(r(light)).toBeGreaterThan(r(heavy));
    expect(intensityFactor({ weight: 100, reps: 5 }, 100 * (1 + 5 / 30))).toBe(1);
    expect(intensityFactor({ weight: 50, reps: 5 }, 100 * (1 + 5 / 30))).toBe(0.4);
    expect(intensityFactor({ weight: 0, reps: 12 }, 0)).toBe(0.8);
    expect(intensityFactor({ weight: 20, reps: 5, kind: "failure" }, 500)).toBe(1);
  });

  it("ignora aquecimento, outro perfil e estímulos de mais de 8 dias", () => {
    const history = [
      session("aquecimento", T0, [bench(3, 40, 10, { kind: "warmup" })]),
      session("outro", T0, [bench()], "visita"),
      session("antigo", T0 - 9 * 24 * H, [bench()])
    ];
    const chest = recoveryByMuscle(estimateRecovery(history, { now: T0 + H, lookup, profileId: "personal" })).get("chest");
    expect(chest.recovery).toBe(100);
    expect(chest.hoursSince).toBe(9 * 24 + 1); // o último estímulo real ainda aparece
  });

  it("usa os primários da sessão e o catálogo para os secundários", () => {
    const [load] = sessionLoads([session("s", T0, [{ id: "Squat", sets: sets(3, 100, 5) }])], { lookup });
    expect(Object.fromEntries(load.load)).toEqual({ quadriceps: 3, glutes: 1.5, hamstrings: 1.5 });
  });

  it("estados por faixa", () => {
    expect([95, 90, 89, 50, 49, 0].map(recoveryState)).toEqual(["fresca", "fresca", "recuperando", "recuperando", "fadigada", "fadigada"]);
  });
});
