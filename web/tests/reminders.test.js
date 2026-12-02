import { describe, expect, it } from "vitest";
import {
  adherence, dueToday, logId, logsFromNativeEvents, makeLog, mergeLogs, nextOccurrence, normalizeReminder,
  occurrencesOn, scheduleOccursOn, summarizeSchedule, toNativeRules, validateReminder
} from "../src/domain/reminders.js";

// Horário local fixo (o teste não depende do fuso da máquina).
const at = (date, time = "00:00") => {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
};

const reminder = (schedule, extra = {}) => ({
  id: "r1", profileId: "personal", kind: "supplement", name: "Creatina", active: true, createdAt: at("2026-01-01"),
  schedule: { startDate: "2026-01-01", times: ["08:00"], ...schedule }, ...extra
});

const creatina = reminder({ type: "daily" });
const duasVezes = reminder({ type: "daily", times: ["20:00", "08:00", "08:00"] });
const semanal = reminder({ type: "weekly", weekdays: [1], times: ["20:00"] }); // segunda
const mensal31 = reminder({ type: "monthly", dayOfMonth: 31, times: ["09:00"] }, { kind: "medicine", name: "Vitamina D" });
const cada3 = reminder({ type: "interval", everyDays: 3, startDate: "2026-12-30", times: ["09:00"] });

describe("recorrência", () => {
  it("todo dia, com dois horários ordenados e sem repetição", () => {
    expect(occurrencesOn(creatina, "2026-12-02")).toEqual(["08:00"]);
    expect(occurrencesOn(duasVezes, "2026-12-02")).toEqual(["08:00", "20:00"]);
    expect(occurrencesOn(creatina, "2025-12-31")).toEqual([]); // antes do início
  });

  it("uma vez por semana", () => {
    expect(occurrencesOn(semanal, "2026-11-30")).toEqual(["20:00"]);
    expect(occurrencesOn(semanal, "2026-12-02")).toEqual([]);
    expect(scheduleOccursOn({ ...semanal.schedule, weekdays: [0, 6] }, "2026-12-06")).toBe(true);
  });

  it("dia 31 cai no último dia dos meses curtos (inclusive fevereiro bissexto)", () => {
    expect(occurrencesOn(mensal31, "2026-01-31")).toEqual(["09:00"]);
    expect(occurrencesOn(mensal31, "2026-04-30")).toEqual(["09:00"]);
    expect(occurrencesOn(mensal31, "2026-04-29")).toEqual([]);
    expect(occurrencesOn(mensal31, "2026-02-28")).toEqual(["09:00"]);
    expect(occurrencesOn(mensal31, "2028-02-28")).toEqual([]);
    expect(occurrencesOn(mensal31, "2028-02-29")).toEqual(["09:00"]);
    const dia5 = reminder({ type: "monthly", dayOfMonth: 5 });
    expect(occurrencesOn(dia5, "2026-12-05")).toEqual(["08:00"]);
    expect(occurrencesOn(dia5, "2026-12-06")).toEqual([]);
  });

  it("a cada 3 dias, ancorado na data de início, atravessando a virada do ano", () => {
    expect(occurrencesOn(cada3, "2026-12-30")).toEqual(["09:00"]);
    expect(occurrencesOn(cada3, "2026-12-31")).toEqual([]);
    expect(occurrencesOn(cada3, "2027-01-02")).toEqual(["09:00"]);
    expect(occurrencesOn(cada3, "2026-12-27")).toEqual([]); // antes do início
  });

  it("endDate é inclusivo e lembrete pausado não tem doses", () => {
    const curto = reminder({ type: "daily", endDate: "2026-12-31" });
    expect(occurrencesOn(curto, "2026-12-31")).toEqual(["08:00"]);
    expect(occurrencesOn(curto, "2027-01-01")).toEqual([]);
    expect(occurrencesOn({ ...creatina, active: false }, "2026-12-02")).toEqual([]);
  });

  it("ano bissexto: todo dia passa por 29/02", () => {
    const todo = reminder({ type: "daily", startDate: "2028-02-28" });
    expect(nextOccurrence(todo, "2028-02-28T08:00")).toMatchObject({ date: "2028-02-29", time: "08:00" });
    expect(nextOccurrence(todo, "2028-02-29T09:00")).toMatchObject({ date: "2028-03-01", time: "08:00" });
  });
});

describe("próxima dose", () => {
  it("é estritamente depois do minuto informado", () => {
    expect(nextOccurrence(duasVezes, "2026-12-02T07:59")).toMatchObject({ date: "2026-12-02", time: "08:00" });
    expect(nextOccurrence(duasVezes, "2026-12-02T08:00")).toMatchObject({ date: "2026-12-02", time: "20:00" });
    expect(nextOccurrence(duasVezes, "2026-12-02T20:00")).toMatchObject({ date: "2026-12-03", time: "08:00" });
  });

  it("aceita data (desde o começo do dia), epoch ou Date e devolve `at` no relógio local", () => {
    expect(nextOccurrence(duasVezes, "2026-12-02")).toEqual({ date: "2026-12-02", time: "08:00", at: at("2026-12-02", "08:00") });
    expect(nextOccurrence(duasVezes, at("2026-12-02", "12:30"))).toMatchObject({ date: "2026-12-02", time: "20:00" });
    expect(nextOccurrence(duasVezes, new Date(at("2026-12-31", "21:00")))).toMatchObject({ date: "2027-01-01", time: "08:00" });
  });

  it("antes do início vai para o primeiro dia; respeita mês curto, intervalo e fim", () => {
    expect(nextOccurrence(cada3, "2026-01-10")).toMatchObject({ date: "2026-12-30" });
    expect(nextOccurrence(cada3, "2026-12-30T10:00")).toMatchObject({ date: "2027-01-02", time: "09:00" });
    expect(nextOccurrence(mensal31, "2026-02-01")).toMatchObject({ date: "2026-02-28" });
    expect(nextOccurrence(mensal31, "2026-02-28T09:00")).toMatchObject({ date: "2026-03-31" });
    expect(nextOccurrence(reminder({ type: "daily", endDate: "2026-12-02" }), "2026-12-02T08:00")).toBeNull();
    expect(nextOccurrence({ ...creatina, active: false }, "2026-12-02")).toBeNull();
    expect(nextOccurrence(reminder({ type: "weekly", weekdays: [3] }), "2026-12-03")).toMatchObject({ date: "2026-12-09" });
  });

  it("intervalo longo é encontrado (limite de busca igual ao do Java)", () => {
    const anual = reminder({ type: "interval", everyDays: 365, startDate: "2026-01-01" });
    expect(nextOccurrence(anual, "2026-01-01T09:00")).toMatchObject({ date: "2027-01-01" });
  });
});

describe("doses de hoje", () => {
  const logs = [
    makeLog(duasVezes, "2026-12-02", "08:00", "taken", at("2026-12-02", "08:05")),
    makeLog(semanal, "2026-11-30", "20:00", "skipped", at("2026-11-30", "20:10"))
  ];

  it("marca tomado, pendente e atrasado", () => {
    const now = at("2026-12-02", "20:10");
    const items = dueToday([duasVezes, mensal31], logs, now);
    expect(items.map((i) => [i.time, i.status])).toEqual([["08:00", "tomado"], ["20:00", "pendente"]]);
    const later = dueToday([duasVezes], logs, at("2026-12-02", "20:30"));
    expect(later[1].status).toBe("atrasado");
    expect(later[1].minutesUntil).toBe(-30);
  });

  it("pulado fica pulado; adiado é pendente por 15 min e depois atrasado", () => {
    expect(dueToday([semanal], logs, at("2026-11-30", "23:00"))[0].status).toBe("pulado");
    const snoozed = [makeLog(creatina, "2026-12-02", "08:00", "snoozed", at("2026-12-02", "08:40"))];
    expect(dueToday([creatina], snoozed, at("2026-12-02", "08:50"))[0]).toMatchObject({ status: "pendente", snoozedUntil: at("2026-12-02", "08:55") });
    expect(dueToday([creatina], snoozed, at("2026-12-02", "08:56"))[0].status).toBe("atrasado");
  });

  it("o registro mais recente da dose vale (adiou e depois tomou)", () => {
    const both = [
      makeLog(creatina, "2026-12-02", "08:00", "taken", at("2026-12-02", "08:20")),
      makeLog(creatina, "2026-12-02", "08:00", "snoozed", at("2026-12-02", "08:01"))
    ];
    expect(dueToday([creatina], both, at("2026-12-02", "09:00"))[0].status).toBe("tomado");
  });
});

describe("adesão", () => {
  it("conta doses esperadas, tomadas, puladas e esquecidas na janela", () => {
    const logs = [
      makeLog(creatina, "2026-11-26", "08:00", "taken", 1),
      makeLog(creatina, "2026-11-27", "08:00", "taken", 1),
      makeLog(creatina, "2026-11-28", "08:00", "skipped", 1),
      makeLog(creatina, "2026-12-01", "08:00", "taken", 1),
      makeLog({ ...creatina, id: "outro" }, "2026-11-29", "08:00", "taken", 1)
    ];
    // 7 dias: 26/11 a 02/12. Hoje às 08:10 a dose ainda não está atrasada, então não conta.
    expect(adherence(creatina, logs, 7, at("2026-12-02", "08:10"))).toEqual({ days: 7, expected: 6, taken: 3, skipped: 1, missed: 2, rate: 0.5, percent: 50 });
    // Às 09:00 a dose de hoje já conta como esquecida.
    expect(adherence(creatina, logs, 7, at("2026-12-02", "09:00"))).toMatchObject({ expected: 7, missed: 3 });
  });

  it("não cobra doses de antes da criação nem lembrete pausado", () => {
    // Criado em 01/12 às 10:00: a dose das 08:00 desse dia não é cobrada; a de hoje sim.
    const novo = { ...creatina, createdAt: at("2026-12-01", "10:00") };
    expect(adherence(novo, [], 7, at("2026-12-02", "09:00"))).toMatchObject({ expected: 1, taken: 0, rate: 0 });
    // Se a pessoa registrou mesmo assim, conta.
    expect(adherence(novo, [makeLog(novo, "2026-12-01", "08:00", "taken", 1)], 7, at("2026-12-02", "09:00"))).toMatchObject({ expected: 2, taken: 1 });
    // Criado hoje às 15:00: a dose das 08:00 não aparece como atrasada.
    const hoje = { ...duasVezes, createdAt: at("2026-12-02", "15:00") };
    expect(dueToday([hoje], [], at("2026-12-02", "15:05")).map((d) => d.time)).toEqual(["20:00"]);
    expect(adherence({ ...creatina, active: false }, [], 7, at("2026-12-02", "09:00"))).toMatchObject({ expected: 0, rate: null, paused: true });
    expect(adherence(semanal, [], 7, at("2026-12-02", "09:00"))).toMatchObject({ expected: 1, missed: 1 });
  });
});

describe("resumo em texto", () => {
  it("descreve cada tipo de frequência", () => {
    expect(summarizeSchedule(creatina.schedule)).toBe("Todo dia às 08:00");
    expect(summarizeSchedule(duasVezes.schedule)).toBe("Todo dia às 08:00 e 20:00");
    expect(summarizeSchedule(semanal.schedule)).toBe("Toda segunda às 20:00");
    expect(summarizeSchedule({ ...semanal.schedule, weekdays: [0] })).toBe("Todo domingo às 20:00");
    expect(summarizeSchedule({ ...semanal.schedule, weekdays: [5, 1, 3] })).toBe("Segunda, quarta e sexta às 20:00");
    expect(summarizeSchedule({ ...semanal.schedule, weekdays: [1, 2, 3, 4, 5] })).toBe("De segunda a sexta às 20:00");
    expect(summarizeSchedule({ type: "monthly", dayOfMonth: 5, times: ["09:00"], startDate: "2026-01-01" })).toBe("Dia 5 de cada mês às 09:00");
    expect(summarizeSchedule(mensal31.schedule)).toBe("Dia 31 de cada mês (ou o último dia do mês) às 09:00");
    expect(summarizeSchedule(cada3.schedule)).toBe("A cada 3 dias às 09:00");
    expect(summarizeSchedule({ ...cada3.schedule, everyDays: 2 })).toBe("Dia sim, dia não às 09:00");
    expect(summarizeSchedule({ ...creatina.schedule, times: ["07:00", "13:00", "21:00"], endDate: "2026-12-31" })).toBe("Todo dia às 07:00, 13:00 e 21:00 até 31/12/2026");
  });
});

describe("validação", () => {
  it("aceita os exemplos do dia a dia", () => {
    for (const r of [creatina, duasVezes, semanal, mensal31, cada3]) expect(validateReminder(r)).toEqual({ valid: true, errors: {} });
    expect(validateReminder({ ...cada3, schedule: { ...cada3.schedule, everyDays: "3" } }).valid).toBe(true);
  });

  it("aponta cada campo com mensagem em português", () => {
    const { valid, errors } = validateReminder({
      kind: "vitamina", name: "  ", dose: "x".repeat(81),
      schedule: { type: "weekly", times: ["25:00"], weekdays: [], startDate: "2026-02-30", endDate: "2025-01-01" }
    });
    expect(valid).toBe(false);
    expect(errors).toMatchObject({
      profileId: "Perfil não informado.", kind: "Escolha remédio ou suplemento.", name: "Informe o nome.",
      dose: "Use até 80 caracteres na dose.", times: expect.stringMatching(/Horário inválido: 25:00/),
      weekdays: "Escolha pelo menos um dia da semana.", startDate: "Data de início inválida."
    });
    expect(validateReminder({ ...creatina, schedule: { ...creatina.schedule, endDate: "2025-12-31" } }).errors.endDate).toMatch(/antes do início/);
    expect(validateReminder({ ...mensal31, schedule: { ...mensal31.schedule, dayOfMonth: 32 } }).errors.dayOfMonth).toMatch(/entre 1 e 31/);
    expect(validateReminder({ ...cada3, schedule: { ...cada3.schedule, everyDays: 0 } }).errors.everyDays).toMatch(/entre 1 e 365/);
    expect(validateReminder({ ...creatina, schedule: { ...creatina.schedule, times: [] } }).errors.times).toMatch(/pelo menos um horário/);
    expect(validateReminder({ ...creatina, schedule: undefined }).errors.schedule).toBeTruthy();
    expect(validateReminder({ ...creatina, id: "tem espaço" }).errors.id).toBeTruthy();
    // Como o Java: mais de 24 horários na lista (mesmo repetidos) é recusado.
    expect(validateReminder({ ...creatina, schedule: { ...creatina.schedule, times: Array(25).fill("08:00") } }).errors.times).toMatch(/no máximo 24/);
  });

  it("normaliza o registro para gravar", () => {
    const out = normalizeReminder({
      profileId: "p", kind: "supplement", name: "  Creatina ", dose: " 5 g ", notes: "",
      schedule: { type: "weekly", times: ["20:00", "08:00"], weekdays: ["3", 1, 1], dayOfMonth: 9, startDate: "2026-12-01" }
    }, { now: 1000, id: "lembrete-x" });
    expect(out).toEqual({
      id: "lembrete-x", profileId: "p", kind: "supplement", name: "Creatina", dose: "5 g", active: true, createdAt: 1000,
      schedule: { type: "weekly", times: ["08:00", "20:00"], weekdays: [1, 3], startDate: "2026-12-01" }
    });
  });
});

describe("integração com o Android", () => {
  it("converte eventos da notificação em registros, ficando com o mais recente", () => {
    const events = [
      { reminderId: "r1", date: "2026-12-02", time: "08:00", status: "snoozed", at: 10 },
      { reminderId: "r1", date: "2026-12-02", time: "08:00", status: "taken", at: 20 },
      { reminderId: "apagado", date: "2026-12-02", time: "08:00", status: "taken", at: 30 },
      { reminderId: "r1", date: "2026-12-02", time: "8h", status: "taken", at: 40 }
    ];
    const logs = logsFromNativeEvents(events, [creatina]);
    expect(logs).toEqual([{ id: logId("r1", "2026-12-02", "08:00"), reminderId: "r1", profileId: "personal", date: "2026-12-02", time: "08:00", status: "taken", at: 20 }]);
    expect(mergeLogs(logs, [{ ...logs[0], status: "skipped", at: 5 }])[0].status).toBe("taken");
  });

  it("envia só lembretes ativos e válidos, no formato do ReminderRule.parse", () => {
    const rules = toNativeRules([creatina, { ...semanal, id: "r2", active: false }, { ...cada3, id: "r3", name: "" }], { profileNameOf: () => "Arthur" });
    expect(rules).toEqual([{ id: "r1", name: "Creatina", kind: "supplement", dose: "", profileName: "Arthur", schedule: { type: "daily", times: ["08:00"], startDate: "2026-01-01" } }]);
  });
});
