import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { movementPattern, suggestSubstitutes, usageCounts } from "../src/domain/substitution.js";

// Formato real do catálogo (catalog.js / wger-catalog.js).
const ex = (id, name, primary, secondary, equipment, extra = {}) => ({
  id, name, primaryMuscles: primary, secondaryMuscles: secondary, equipment,
  force: "push", mechanic: "compound", level: "beginner", category: "strength", ...extra
});
const CATALOG = [
  ex("Barbell_Bench", "Barbell Bench Press - Medium Grip", ["chest"], ["shoulders", "triceps"], "barbell"),
  ex("Dumbbell_Bench", "Dumbbell Bench Press", ["chest"], ["shoulders", "triceps"], "dumbbell"),
  ex("Machine_Press", "Leverage Chest Press", ["chest"], ["shoulders", "triceps"], "machine"),
  ex("Pushups", "Pushups", ["chest"], ["shoulders", "triceps"], "body only"),
  ex("Cable_Fly", "Cable Crossover", ["chest"], ["shoulders"], "cable", { mechanic: "isolation" }),
  ex("Dips", "Dips - Chest Version", ["chest"], ["shoulders", "triceps"], "body only", { level: "intermediate" }),
  ex("Close_Grip", "Close-Grip Barbell Bench Press", ["triceps"], ["chest", "shoulders"], "barbell"),
  ex("Dips_Tri", "Dips - Triceps Version", ["triceps", "chest"], ["shoulders"], "body only"),
  ex("Chest_Stretch", "Chest Stretch on Stability Ball", ["chest"], [], "exercise ball", { category: "stretching", force: "static" }),
  ex("Plyo_Push", "Plyo Push-up", ["chest"], [], "body only", { category: "plyometrics" }),
  { id: "wger-1", name: "Supino em máquina articulada", primaryMuscles: ["chest"], secondaryMuscles: ["triceps"], equipment: "" },
  ex("Squat", "Barbell Squat", ["quadriceps"], ["glutes", "hamstrings", "lower back"], "barbell"),
  ex("Leg_Press", "Leg Press", ["quadriceps"], ["glutes", "hamstrings"], "machine"),
  ex("Goblet", "Goblet Squat", ["quadriceps"], ["glutes"], "kettlebells"),
  ex("Good_Morning", "Good Morning", ["hamstrings"], ["lower back", "glutes"], "barbell", { force: "pull" }),
  ex("Back_Ext", "Hyperextensions (Back Extensions)", ["lower back"], ["glutes", "hamstrings"], "other")
];

const history = [
  { id: "s1", records: [{ id: "Dumbbell_Bench", sets: [{ weight: 30, reps: 10 }] }, { id: "Leg_Press", sets: [{ weight: 150, reps: 10 }] }] },
  { id: "s2", records: [{ id: "Dumbbell_Bench", sets: [{ weight: 30, reps: 10 }] }, { id: "Cable_Fly", sets: [] }] }
];

describe("padrão de movimento", () => {
  it("reconhece nomes em inglês e português", () => {
    const pattern = (name) => movementPattern({ name });
    expect(pattern("Barbell Bench Press - Medium Grip")).toBe("horizontal-push");
    expect(pattern("Supino inclinado com halteres")).toBe("horizontal-push");
    expect(pattern("Flexão declinada")).toBe("horizontal-push");
    expect(pattern("Flexão de quadril com elástico")).toBeNull();
    expect(pattern("Seated Leg Curl")).toBe("knee-flexion");
    expect(pattern("Rosca direta com barra")).toBe("curl");
    expect(pattern("Upright Barbell Row")).toBe("raise");
    expect(pattern("Seated Cable Rows")).toBe("horizontal-pull");
    expect(pattern("Wide-Grip Lat Pulldown")).toBe("vertical-pull");
    expect(pattern("Romanian Deadlift")).toBe("hinge");
    expect(pattern("Bulgarian Split Squat")).toBe("lunge");
    expect(pattern("Leg Press")).toBe("squat");
    expect(pattern("Triceps Pushdown")).toBe("triceps-extension");
    expect(pattern("Algo sem nome conhecido")).toBeNull();
  });

  it("conta sessões em que o exercício teve séries", () => {
    expect(Object.fromEntries(usageCounts(history))).toEqual({ Dumbbell_Bench: 2, Leg_Press: 1 });
  });
});

describe("substituição", () => {
  it("sem barra: só alternativas sem barra, já feitas primeiro, com motivo curto", () => {
    const list = suggestSubstitutes("Barbell_Bench", CATALOG, { sessions: history, unavailableEquipment: ["barbell"] });
    const ids = list.map((r) => r.id);
    expect(ids[0]).toBe("Dumbbell_Bench");
    expect(list[0].reason).toBe("Mesmo músculo, sem barra, você já fez");
    expect(list[0].timesDone).toBe(2);
    expect(ids).not.toContain("Close_Grip"); // barra indisponível
    expect(ids).not.toContain("Chest_Stretch"); // alongamento
    expect(ids).not.toContain("Plyo_Push"); // pliometria
    expect(ids).toContain("Machine_Press");
    expect(list.find((r) => r.id === "Machine_Press").reason).toBe("Mesmo músculo, sem barra, mesmo movimento");
    // Item do wger sem equipamento informado fica abaixo dos equivalentes conhecidos.
    expect(ids.indexOf("wger-1")).toBeGreaterThan(ids.indexOf("Machine_Press"));
  });

  it("sem restrição: mesmo equipamento ganha pontos e o motivo cita o equipamento diferente", () => {
    const list = suggestSubstitutes(CATALOG[0], CATALOG, { limit: 3 });
    expect(list).toHaveLength(3);
    expect(list.map((r) => r.id)).not.toContain("Barbell_Bench");
    expect(list.find((r) => r.id === "Dumbbell_Bench")?.reason).toBe("Mesmo músculo, com halteres, mesmo movimento");
    const all = suggestSubstitutes(CATALOG[0], CATALOG, { limit: 20 });
    // Precisa dividir um músculo primário: supino fechado (primário tríceps) não entra; paralela para tríceps sim.
    expect(all.map((r) => r.id)).not.toContain("Close_Grip");
    expect(all.find((r) => r.id === "Dips_Tri").reason).toBe("Também trabalha peito, com peso corporal, mesmo movimento");
  });

  it("poupa um músculo: exclui quem o tem como primário e penaliza como secundário", () => {
    const list = suggestSubstitutes("Squat", CATALOG, { sessions: history, spareMuscles: ["lower back"] });
    expect(list.map((r) => r.id)).toEqual(["Leg_Press", "Goblet"]);
    expect(list[0].reason).toBe("Mesmo músculo, com máquina, poupa lombar");
    const hamstrings = suggestSubstitutes("Good_Morning", CATALOG, { spareMuscles: ["lower back"] });
    expect(hamstrings).toEqual([]); // nenhuma alternativa de posterior sem lombar no catálogo de teste
  });

  it("alvo desconhecido ou músculo alvo todo poupado devolve lista vazia", () => {
    expect(suggestSubstitutes("Nao_Existe", CATALOG)).toEqual([]);
    expect(suggestSubstitutes("Barbell_Bench", CATALOG, { spareMuscles: ["chest"] })).toEqual([]);
  });

  it("funciona com o catálogo real do app", () => {
    const context = vm.createContext({});
    context.window = context;
    for (const file of ["catalog.js", "wger-catalog.js"]) {
      vm.runInContext(readFileSync(fileURLToPath(new URL(`../../app/src/main/assets/${file}`, import.meta.url)), "utf8"), context);
    }
    const catalog = [...context.EXERCISES, ...context.WGER_EXERCISES];
    const list = suggestSubstitutes("Barbell_Bench_Press_-_Medium_Grip", catalog, { unavailableEquipment: ["barbell"], limit: 10 });
    expect(list).toHaveLength(10);
    expect(list.every((r) => r.exercise.primaryMuscles.includes("chest") && r.exercise.equipment !== "barbell")).toBe(true);
    expect(list.slice(0, 5).map((r) => r.id)).toContain("Dumbbell_Bench_Press");
    expect(list[0].reason).toMatch(/^Mesmo músculo, sem barra/);
  });
});
