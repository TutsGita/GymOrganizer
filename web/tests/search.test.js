// Busca de exercícios: os mais comuns primeiro e tolerância a erro de digitação.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { exerciseName, mergeCatalog, searchCatalog, setCustomExercises } from "../src/catalog/catalog.js";

const ASSETS = new URL("../../app/src/main/assets/", import.meta.url);
const globals = {};
for (const file of ["catalog.js", "wger-catalog.js", "catalog-pt.js", "nomes-pt.js", "wger-videos.js", "commons-videos.js", "exercise-media.js", "offline-videos.js"]) {
  const source = readFileSync(new URL(file, ASSETS), "utf8");
  new Function("window", `${source};if (typeof EXERCISES !== "undefined") window.EXERCISES = EXERCISES;`)(globals);
}
const names = (query, options) => searchCatalog(query, options).map((item) => exerciseName(item.id));

beforeAll(() => setCustomExercises([...mergeCatalog(globals).values()]));

describe("busca de exercícios", () => {
  it("traz o exercício mais comum primeiro, em português e em inglês", () => {
    expect(names("supino")[0]).toBe("Supino reto com barra");
    expect(names("bench press")[0]).toBe("Supino reto com barra");
    expect(names("agachamento")[0]).toBe("Agachamento com barra");
  });

  it("acha mesmo com erro de digitação", () => {
    expect(names("panturilha").length).toBeGreaterThan(5);
    expect(names("panturilha")[0].toLowerCase()).toContain("panturrilha");
    expect(names("agaxamento")[0]).toBe("Agachamento com barra");
    expect(names("supno reto")[0]).toBe("Supino reto com barra");
  });

  it("não inventa resultado para texto sem sentido nem para palavra curta", () => {
    expect(names("zzzqqq")).toEqual([]);
    expect(names("xqz")).toEqual([]);
  });
});
