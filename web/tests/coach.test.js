import { describe, expect, it } from "vitest";
import { COACH_THRESHOLDS, analyze, dailyProtein, loadIncrement } from "../src/domain/coach.js";
import { makeLog } from "../src/domain/reminders.js";
import { addDays } from "../src/domain/calendar.js";

const TODAY = "2026-12-02";
const NOW = new Date(2026, 11, 2, 12, 0).getTime();
// Treino `n` dias atrás, às 18:00.
const ago = (n, time = 18) => new Date(2026, 11, 2 - n, time, 0).getTime();
const date = (n) => addDays(TODAY, -n);

const CATALOG = {
  Bench: { id: "Bench", equipment: "barbell", primaryMuscles: ["chest"], secondaryMuscles: ["shoulders", "triceps"] },
  Squat: { id: "Squat", equipment: "barbell", primaryMuscles: ["quadriceps"], secondaryMuscles: ["glutes", "hamstrings"] },
  Row: { id: "Row", equipment: "cable", primaryMuscles: ["middle back"], secondaryMuscles: ["lats", "biceps"] },
  Pushdown: { id: "Pushdown", equipment: "cable", primaryMuscles: ["triceps"], secondaryMuscles: [] },
  Raise: { id: "Raise", equipment: "dumbbell", primaryMuscles: ["shoulders"], secondaryMuscles: [] }
};
const lookup = (id) => CATALOG[id];
const NAMES = { Bench: "Supino reto", Squat: "Agachamento", Row: "Remada baixa", Pushdown: "Tríceps na polia" };
const nameOf = (id) => NAMES[id];

const rec = (id, sets) => ({ id, primaryMuscles: CATALOG[id]?.primaryMuscles, sets: sets.map(([weight, reps, kind]) => (kind ? { weight, reps, kind } : { weight, reps })) });
let seq = 0;
const session = (daysAgo, records, extra = {}) => ({ id: `s${++seq}`, profileId: "personal", name: "Treino", started: ago(daysAgo) - 3_600_000, ended: ago(daysAgo), records, ...extra });
const run = (context) => analyze({ now: NOW, lookup, nameOf, ...context });
const ofKind = (tips, kind) => tips.filter((t) => t.kind === kind);

describe("subir a carga", () => {
  const plans = [{ id: "a", profileId: "personal", name: "Treino A", exercises: [{ id: "Bench", sets: 3, reps: 10, weight: 60 }, { id: "Squat", sets: 3, reps: 8, weight: 100 }] }];

  it("topo da faixa em todas as séries por 2 sessões -> incremento realista", () => {
    const sessions = [
      session(6, [rec("Bench", [[60, 10], [60, 10], [60, 11], [20, 15, "warmup"]]), rec("Squat", [[100, 8], [100, 7]])]),
      session(2, [rec("Bench", [[60, 10], [60, 10], [60, 10]]), rec("Squat", [[100, 8], [100, 8]])])
    ];
    const tips = ofKind(run({ sessions, plans }), "carga");
    expect(tips).toHaveLength(1);
    expect(tips[0]).toMatchObject({
      id: "carga:Bench", severity: "destaque", title: "Hora de subir a carga: Supino reto",
      action: { type: "increase-load", exerciseId: "Bench", from: 60, to: 62.5 },
      evidence: { targetReps: 10, weight: 60, increment: 2.5, reps: [[10, 10, 11], [10, 10, 10]] }
    });
    expect(tips[0].text).toBe("Você fez 10+ repetições em todas as séries nos dois últimos treinos com 60 kg. Tente 62,5 kg na próxima; se a técnica piorar, volte.");
  });

  it("usa o topo da faixa do mesociclo (target.repsMax) e ignora treino antigo ou carga que caiu", () => {
    const periodized = [{ ...plans[0], exercises: [{ id: "Bench", sets: 3, reps: 12, target: { repsMin: 6, repsMax: 8 } }] }];
    const ok = [session(6, [rec("Bench", [[70, 8], [70, 8]])]), session(2, [rec("Bench", [[70, 8], [70, 9]])])];
    expect(ofKind(run({ sessions: ok, plans: periodized }), "carga")[0].action.to).toBe(72.5);
    const old = [session(40, [rec("Bench", [[70, 8], [70, 8]])]), session(30, [rec("Bench", [[70, 8], [70, 8]])])];
    expect(ofKind(run({ sessions: old, plans: periodized }), "carga")).toEqual([]);
    const dropped = [session(6, [rec("Bench", [[75, 8], [75, 8]])]), session(2, [rec("Bench", [[70, 8], [70, 8]])])];
    expect(ofKind(run({ sessions: dropped, plans: periodized }), "carga")).toEqual([]);
  });

  it("incremento por equipamento e carga", () => {
    expect(loadIncrement(CATALOG.Bench, 60)).toBe(2.5);
    expect(loadIncrement(CATALOG.Squat, 100)).toBe(5);
    expect(loadIncrement(CATALOG.Squat, 30)).toBe(2.5);
    expect(loadIncrement(CATALOG.Raise, 8)).toBe(1); // halter leve: no máximo 10% (mínimo 1 kg)
    expect(loadIncrement(CATALOG.Raise, 24)).toBe(2);
    expect(loadIncrement(CATALOG.Row, 60)).toBe(5);
    expect(loadIncrement(CATALOG.Pushdown, 25)).toBe(2.5);
    expect(loadIncrement(undefined, 40)).toBe(2.5);
  });
});

describe("equilíbrio do treino", () => {
  // 6 treinos de tronco em 28 dias: 5 séries de empurrar e 1 de puxar por treino, nada de pernas.
  const sessions = [3, 7, 11, 15, 19, 23].map((d) => session(d, [rec("Bench", [[60, 8], [60, 8], [60, 8]]), rec("Pushdown", [[25, 12], [25, 12]]), rec("Row", [[50, 10]])]));

  it("aponta empurrar × puxar, superior × inferior e grupos esquecidos", () => {
    const tips = run({ sessions });
    expect(tips.find((t) => t.id === "equilibrio:empurrar-puxar")).toMatchObject({ severity: "aviso", evidence: { push: 30, pull: 6, ratio: 5 } });
    expect(tips.find((t) => t.id === "equilibrio:empurrar-puxar").text).toBe("Nos últimos 28 dias foram 30 séries de empurrar e 6 de puxar. Inclua remadas ou puxadas para equilibrar ombros e postura.");
    expect(tips.find((t) => t.id === "equilibrio:superior-inferior")).toMatchObject({ severity: "aviso", title: "Pernas com pouco volume" });
    // Costas e ombros aparecem como secundários, então não são "esquecidos".
    expect(ofKind(tips, "negligenciado").map((t) => t.id)).toEqual(["negligenciado:glutes", "negligenciado:hamstrings", "negligenciado:quadriceps"]);
    expect(tips.find((t) => t.id === "negligenciado:glutes").title).toBe("Glúteos sem treino há 28+ dias");
  });

  it("treino equilibrado não gera aviso; poucos dados também não", () => {
    const balanced = [3, 7, 11, 15, 19, 23].map((d) => session(d, [rec("Bench", [[60, 8], [60, 8]]), rec("Row", [[50, 10], [50, 10]]), rec("Squat", [[80, 8], [80, 8]])]));
    const tips = run({ sessions: balanced });
    expect(ofKind(tips, "equilibrio")).toEqual([]);
    expect(ofKind(tips, "negligenciado")).toEqual([]);
    expect(ofKind(run({ sessions: sessions.slice(0, 3) }), "negligenciado")).toEqual([]);
  });
});

describe("força, platô e deload", () => {
  // Agachamento subindo 2,5 kg por semana; supino caindo; remada parada.
  const weeks = [42, 35, 28, 21, 14, 7, 0];
  const rising = weeks.map((d, i) => session(d + 1, [rec("Squat", [[100 + i * 2.5, 5]])]));
  const falling = weeks.map((d, i) => session(d + 2, [rec("Bench", [[80 - i * 2.5, 5]])]));
  const flat = [50, 45, 20, 12, 4].map((d) => session(d, [rec("Row", [[60, 10]])]));

  it("força em alta e em queda pela reta do 1RM estimado", () => {
    const tips = run({ sessions: [...rising, ...falling] });
    const up = tips.find((t) => t.id === "forca:Squat");
    expect(up).toMatchObject({ severity: "destaque", title: "Força em alta: Agachamento", evidence: { sessions: 7, weeks: 6 } });
    expect(up.evidence.pctPerWeek).toBeGreaterThan(1);
    expect(up.text).toMatch(/^Seu 1RM estimado subiu cerca de 17,5 kg em 6 semanas \(\+2(,\d)?% por semana\)\. Continue assim\.$/);
    const down = tips.find((t) => t.id === "forca:Bench");
    expect(down).toMatchObject({ severity: "aviso", title: "Força em queda: Supino reto", action: { type: "deload" } });
    expect(tips.find((t) => t.id === "plato:Bench")).toBeUndefined(); // queda não vira platô também
  });

  it("platô e sugestão de deload (fora de mesociclo ativo)", () => {
    const tips = run({ sessions: [...falling, ...flat] });
    expect(tips.find((t) => t.id === "plato:Row")).toMatchObject({ severity: "info", action: { type: "substitute", exerciseId: "Row" }, evidence: { recentSessions: 3, priorSessions: 2 } });
    expect(tips.find((t) => t.id === "deload")).toMatchObject({ severity: "aviso", evidence: { stalledExercises: 2 } });
    expect(tips.find((t) => t.id === "deload").text).toMatch(/^2 exercícios principais pararam de evoluir/);
    const withMeso = run({ sessions: [...falling, ...flat], mesocycles: [{ id: "m", profileId: "personal", status: "active" }] });
    expect(withMeso.find((t) => t.id === "deload")).toBeUndefined();
  });

  it("um só exercício parado só pede deload com 8+ semanas seguidas de treino", () => {
    expect(run({ sessions: flat }).find((t) => t.id === "deload")).toBeUndefined();
    // 9 semanas seguidas com tríceps evoluindo (não conta como parado).
    const streak = Array.from({ length: 9 }, (_, w) => session(w * 7 + 1, [rec("Pushdown", [[40 - w * 2, 12]])]));
    expect(run({ sessions: [...flat, ...streak] }).find((t) => t.id === "deload")).toMatchObject({ evidence: { stalledExercises: 1, weekStreak: 9 } });
  });
});

describe("peso corporal", () => {
  const weights = (values) => values.map((weight, i) => ({ id: `p:${date(21 - i * 7)}`, profileId: "personal", date: date(21 - i * 7), weight }));

  it("perda no ritmo, rápida demais ou parada, conforme a meta da nutrição", () => {
    const lose = { nutritionGoal: { type: "lose", activity: "1.6" } };
    expect(run({ measurements: weights([80, 79.5, 79, 78.5]), wellness: lose }).find((t) => t.id === "peso:tendencia")).toMatchObject({ severity: "destaque", title: "Perda de peso no ritmo", evidence: { kgPerWeek: -0.5, goal: "lose" } });
    const fast = run({ measurements: weights([80, 79, 78, 77]), wellness: lose }).find((t) => t.id === "peso:tendencia");
    expect(fast).toMatchObject({ severity: "aviso", title: "Perda de peso rápida" });
    expect(fast.text).toMatch(/converse com um profissional de saúde/);
    expect(run({ measurements: weights([80, 80.1, 79.9, 80]), wellness: lose }).find((t) => t.id === "peso:tendencia")).toMatchObject({ severity: "info", title: "Peso estável" });
  });

  it("ganho de massa e sem meta", () => {
    const muscle = { nutritionGoal: { type: "muscle" } };
    expect(run({ measurements: weights([70, 70.2, 70.4, 70.6]), wellness: muscle }).find((t) => t.id === "peso:tendencia")).toMatchObject({ severity: "destaque", title: "Ganho de peso no ritmo" });
    expect(run({ measurements: weights([70, 70.5, 71, 71.5]), wellness: muscle }).find((t) => t.id === "peso:tendencia")).toMatchObject({ severity: "aviso", title: "Ganho de peso rápido" });
    expect(run({ measurements: weights([70, 70.6, 71.2, 71.8]) }).find((t) => t.id === "peso:tendencia")).toMatchObject({ severity: "info", title: "Peso subindo" });
    expect(run({ measurements: weights([70, 70.1, 70, 70.1]) }).find((t) => t.id === "peso:tendencia")).toBeUndefined();
    expect(run({ measurements: weights([80, 77]) }).find((t) => t.id === "peso:tendencia")).toBeUndefined(); // poucos pontos
  });
});

describe("proteína", () => {
  // Proteína por 100 g × porção: 20 g/100 g × 600 g = 120 g; × 300 g = 60 g.
  const meals = {};
  for (let d = 8; d <= 27; d++) meals[date(d)] = [{ id: `f${d}`, name: "Frango", portion: 600, protein: 20 }];
  for (let d = 0; d <= 3; d++) meals[date(d)] = [{ id: `g${d}`, name: "Frango", portion: 300, protein: 20 }, { id: `h${d}`, name: "Sem rótulo", portion: 100, protein: null }];
  const measurements = [{ id: "m", profileId: "personal", date: date(1), weight: 80 }];

  it("soma a proteína do dia e ignora alimentos sem o dado", () => {
    const days = dailyProtein({ meals });
    expect(days.get(date(0))).toBe(60);
    expect(days.get(date(10))).toBe(120);
    expect(days.size).toBe(24);
    expect(dailyProtein({ meals: { [TODAY]: [{ portion: 100, protein: null }] } }).size).toBe(0);
  });

  it("queda da média de 7 dias contra a de 28 e meta própria", () => {
    const tips = run({ wellness: { meals }, measurements });
    expect(tips.find((t) => t.id === "proteina:queda")).toMatchObject({ severity: "aviso", evidence: { avg7: 60, avg28: 110 } });
    expect(tips.find((t) => t.id === "proteina:queda").text).toMatch(/^Média de 60 g por dia nos últimos 7 dias, contra 110 g no mês\./);
    // Referência mínima de 0,8 g/kg (64 g) não dispara com 60 g (dentro dos 90%).
    expect(tips.find((t) => t.id === "proteina:meta")).toBeUndefined();
    const withGoal = run({ wellness: { meals }, measurements, goals: { proteinGrams: 140 } });
    expect(withGoal.find((t) => t.id === "proteina:meta")).toMatchObject({ severity: "aviso", title: "Proteína abaixo da sua meta", evidence: { reference: 140 } });
    const lowRef = run({ wellness: { meals }, measurements: [{ ...measurements[0], weight: 100 }] });
    expect(lowRef.find((t) => t.id === "proteina:meta")).toMatchObject({ severity: "info", title: "Proteína abaixo da referência" });
    expect(lowRef.find((t) => t.id === "proteina:meta").text).toMatch(/fale com um nutricionista/);
  });
});

describe("sono", () => {
  const night = (d, bedtime, wake, quality) => ({ id: `n${d}`, profileId: "personal", date: date(d), bedtime, wake, quality });

  it("sono curto recorrente e qualidade baixa", () => {
    const sleep = [0, 1, 2, 3, 5].map((d) => night(d, "01:00", "07:00", 2));
    const tips = run({ sleep });
    expect(tips.find((t) => t.id === "sono:curto")).toMatchObject({ severity: "aviso", title: "Sono curto em 5 das últimas 5 noites", evidence: { avgMinutes: 360, goalMinutes: 480 } });
    expect(tips.find((t) => t.id === "sono:curto").text).toMatch(/Média de 6 h contra a meta de 8 h\..*procure um médico\.$/);
    expect(tips.find((t) => t.id === "sono:qualidade")).toMatchObject({ severity: "aviso" });
    expect(run({ sleep, goals: { sleepHours: 6.5 } }).find((t) => t.id === "sono:curto")).toBeUndefined();
    expect(run({ sleep: sleep.slice(0, 3) }).filter((t) => t.kind === "sono")).toEqual([]);
  });
});

describe("adesão a lembretes", () => {
  const base = { profileId: "personal", active: true, createdAt: ago(60), schedule: { type: "daily", times: ["08:00"], startDate: date(60) } };
  const remedio = { ...base, id: "rem", kind: "medicine", name: "Losartana" };
  const creatina = { ...base, id: "cre", kind: "supplement", name: "Creatina" };
  const logs = (reminder, days) => days.map((d) => makeLog(reminder, date(d), "08:00", "taken", ago(d, 8)));

  it("remédio com adesão baixa vira aviso, sem sugerir dose", () => {
    const tips = run({ reminders: [remedio, creatina], reminderLog: [...logs(remedio, [1, 2, 3, 4, 5]), ...logs(creatina, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])] });
    const tip = tips.find((t) => t.id === "adesao:rem");
    expect(tip).toMatchObject({ severity: "aviso", title: "Doses sem registro: Losartana", action: { type: "open-reminder", reminderId: "rem" }, evidence: { expected: 14, taken: 5 } });
    expect(tip.text).toMatch(/não mude a dose por conta própria/);
    expect(tips.find((t) => t.id === "adesao:cre")).toBeUndefined(); // 13 de 14
  });

  it("suplemento esquecido é só informação; pausado não conta", () => {
    const tips = run({ reminders: [creatina, { ...remedio, active: false }], reminderLog: logs(creatina, [1, 2]) });
    expect(tips.find((t) => t.id === "adesao:cre")).toMatchObject({ severity: "info" });
    expect(tips.find((t) => t.id === "adesao:rem")).toBeUndefined();
  });
});

describe("inatividade", () => {
  it("7+ dias é informação, 14+ é aviso, nenhum treino sugere começar", () => {
    expect(run({ sessions: [session(9, [rec("Bench", [[60, 8]])])] }).find((t) => t.id === "inatividade")).toMatchObject({ severity: "info", title: "9 dias sem treinar" });
    expect(run({ sessions: [session(15, [rec("Bench", [[60, 8]])])] }).find((t) => t.id === "inatividade")).toMatchObject({ severity: "aviso" });
    expect(run({ sessions: [session(2, [rec("Bench", [[60, 8]])])] }).find((t) => t.id === "inatividade")).toBeUndefined();
    expect(run({ sessions: [] }).map((t) => t.id)).toEqual(["primeiro-treino"]);
  });
});

describe("ordem, dispensa e determinismo", () => {
  const sessions = [3, 7, 11, 15, 19, 23].map((d) => session(d + 8, [rec("Bench", [[60, 8], [60, 8], [60, 8]]), rec("Pushdown", [[25, 12], [25, 12]]), rec("Row", [[50, 10]])]));
  const sleep = [0, 1, 2, 3].map((d) => ({ id: `n${d}`, profileId: "personal", date: date(d), bedtime: "02:00", wake: "07:00", quality: 4 }));

  it("avisos primeiro, depois destaques, depois informações; mesmo contexto, mesmas dicas", () => {
    const tips = run({ sessions, sleep });
    const order = { aviso: 0, destaque: 1, info: 2 };
    expect(tips.map((t) => order[t.severity])).toEqual([...tips.map((t) => order[t.severity])].sort((a, b) => a - b));
    expect(run({ sessions, sleep })).toEqual(tips);
    for (const tip of tips) {
      expect(tip.title.length).toBeLessThanOrEqual(60);
      expect(typeof tip.text).toBe("string");
      expect(tip.evidence).toBeTruthy();
    }
    expect(tips.map((t) => t.id)).toContain("inatividade");
  });

  it("dispensa por id (lista ou prazo) e limita a quantidade", () => {
    const all = run({ sessions, sleep });
    const first = all[0].id;
    expect(run({ sessions, sleep, dismissed: [first] }).map((t) => t.id)).not.toContain(first);
    expect(run({ sessions, sleep, dismissed: new Set([first]) }).map((t) => t.id)).not.toContain(first);
    expect(run({ sessions, sleep, dismissed: { [first]: NOW + 1 } }).map((t) => t.id)).not.toContain(first);
    expect(run({ sessions, sleep, dismissed: { [first]: NOW - 1 } }).map((t) => t.id)).toContain(first);
    expect(run({ sessions, sleep, limit: 2 })).toHaveLength(2);
  });

  it("filtra pelo perfil", () => {
    const other = sessions.map((s) => ({ ...s, profileId: "visita" }));
    expect(run({ sessions: other, profileId: "personal" }).map((t) => t.id)).toEqual(["primeiro-treino"]);
  });

  it("limiares documentados e exportados", () => {
    expect(COACH_THRESHOLDS.load.sessions).toBe(2);
    expect(COACH_THRESHOLDS.balance.days).toBe(28);
    expect(COACH_THRESHOLDS.adherence.low).toBe(0.7);
  });
});
