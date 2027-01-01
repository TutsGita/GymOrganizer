import { describe, expect, it } from "vitest";
import fixture from "./fixtures/legacy-v1.json";
import { migrateV1toV2, normalizeV1, toLegacyV1 } from "../src/data/migrations/v1-to-v2.js";
import { verifyMigration } from "../src/data/legacy.js";

const OTHER = "scale-1700000200000-x9y8z7";
const clone = (v) => JSON.parse(JSON.stringify(v));

describe("migração v1 -> v2", () => {
  const stores = migrateV1toV2(fixture);

  it("separa cada coleção na sua store", () => {
    expect(stores.profiles.map((p) => p.id)).toEqual(["personal", OTHER]);
    expect(stores.sessions).toHaveLength(3);
    expect(stores.measurements).toHaveLength(3);
    expect(stores.activities).toHaveLength(1);
    expect(stores.wellness).toHaveLength(1);
    expect(stores.customExercises).toHaveLength(1);
    expect(stores.activeSession).toHaveLength(1);
    expect(stores.settings.find((s) => s.key === "rest").value).toBe(90);
    expect(stores.settings.find((s) => s.key === "activeProfileId").value).toBe("personal");
  });

  it("junta peso e impedância do mesmo dia numa medida", () => {
    const day = stores.measurements.find((m) => m.id === "personal:2026-11-27");
    expect(day).toMatchObject({ profileId: "personal", date: "2026-11-27", weight: 81.9, impedance: 512 });
    expect(stores.measurements.find((m) => m.id === "personal:2026-11-20")).not.toHaveProperty("impedance");
  });

  it("coloca as fichas e rotinas no perfil ativo", () => {
    const originals = stores.plans.filter((p) => !p.copiedFrom);
    expect(originals.map((p) => p.profileId)).toEqual(["personal", "personal"]);
    expect(stores.programs[0].profileId).toBe("personal");
  });

  it("dá uma cópia da ficha ao outro perfil que já treinou com ela", () => {
    const copies = stores.plans.filter((p) => p.copiedFrom);
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({ id: "ficha-1700000100000-d4e5f6@" + OTHER, profileId: OTHER, name: "Treino B" });
    expect(copies[0].exercises).toEqual(fixture.plans[1].exercises);
    expect(copies[0].exercises).not.toBe(fixture.plans[1].exercises);
  });

  it("muda o perfil ativo e as fichas seguem o novo dono", () => {
    const blob = { ...clone(fixture), scaleProfileId: OTHER };
    const result = migrateV1toV2(blob);
    expect(result.plans.filter((p) => !p.copiedFrom).every((p) => p.profileId === OTHER)).toBe(true);
    // "personal" treinou o Treino A, então recebe uma cópia dele.
    expect(result.plans.filter((p) => p.copiedFrom).map((p) => [p.name, p.profileId])).toEqual([["Treino A", "personal"]]);
  });

  it("dá ids fixos às sessões e trata sessão sem perfil como 'personal', igual ao app legado", () => {
    expect(new Set(stores.sessions.map((s) => s.id)).size).toBe(3);
    expect(stores.sessions[2].profileId).toBe("personal");
    expect(migrateV1toV2(fixture).sessions.map((s) => s.id)).toEqual(stores.sessions.map((s) => s.id));
  });

  it("não altera o objeto de entrada", () => {
    const before = clone(fixture);
    migrateV1toV2(fixture);
    expect(fixture).toEqual(before);
  });

  it("ida e volta reconstrói o blob original sem perda", () => {
    expect(verifyMigration(fixture, stores)).toEqual([]);
    const rebuilt = toLegacyV1({ ...stores, plans: stores.plans.filter((p) => !p.copiedFrom) });
    expect(rebuilt).toEqual(normalizeV1(fixture));
  });

  it("guarda campos desconhecidos do topo e dos perfis", () => {
    expect(stores.settings.find((s) => s.key === "legacyExtra").value).toEqual({ experimentalFlag: true });
    expect(stores.profiles[0]).toMatchObject({ xp: 1240, trainingHabits: { weeklyGoal: 4 } });
  });

  it("aceita o formato antigo sem scaleProfiles (antes da 0.2)", () => {
    const old = { plans: [{ id: "f1", name: "A", exercises: [] }], history: [], rest: 60, profile: { height: 170, weights: { "2025-01-01": 70 } } };
    const result = migrateV1toV2(old);
    expect(result.profiles).toEqual([{ id: "personal", order: 0, name: "Meu perfil", height: 170 }]);
    expect(result.measurements).toEqual([{ id: "personal:2025-01-01", profileId: "personal", date: "2025-01-01", weight: 70 }]);
    expect(result.plans[0].profileId).toBe("personal");
    expect(verifyMigration(old, result)).toEqual([]);
  });

  it("aceita estado vazio", () => {
    const result = migrateV1toV2({ plans: [], history: [] });
    expect(result.profiles).toHaveLength(1);
    expect(result.plans).toEqual([]);
    expect(result.activeSession).toEqual([]);
  });

  it("detecta quando algo se perderia", () => {
    const broken = migrateV1toV2(fixture);
    broken.sessions.pop();
    expect(verifyMigration(fixture, broken)).toContain("history");
  });
});
