// Nomes revisados (assets/nomes-pt.js): português de academia, sem repetição, e a busca acha pelo novo, pelo antigo e pelo inglês.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALIASES, findByName, mergeCatalog, searchText } from "../src/catalog/catalog.js";
import { movementPattern } from "../src/domain/substitution.js";
import { normalize } from "../src/core/text.js";

const ASSETS = new URL("../../app/src/main/assets/", import.meta.url);
const read = (file) => readFileSync(new URL(file, ASSETS), "utf8");
const globals = {};
for (const file of ["catalog.js", "wger-catalog.js", "catalog-pt.js", "nomes-pt.js", "wger-videos.js", "commons-videos.js", "exercise-media.js", "offline-videos.js"]) {
  new Function("window", `${read(file)};if (typeof EXERCISES !== "undefined") window.EXERCISES = EXERCISES;`)(globals);
}
const NAMES = globals.GYM_NOMES_PT;
const catalog = mergeCatalog(globals);
const items = [...catalog.values()];
const shown = (item) => ALIASES[item.id] || item.name;
const wordsOf = (text) => normalize(text).split(/[^a-z0-9]+/).filter(Boolean);

// Termos em inglês que se falam em academia no Brasil. Só entra aqui o que o professor diria assim.
const ALLOWED = new Set(`leg press kettlebell kettlebells hack smith stiff drop swing swings pullover crossover burpee trx
  clean jerk snatch thruster rack pull muscle up jm tate svend devil pulldown dead bug halo goblet squat sissy
  l t v w x y z`.split(/\s+/).filter(Boolean));
// Palavras que existem nas duas línguas (ou nomes próprios) e aparecem nos nomes originais.
const HOMOGRAPHS = new Set(`a as e o no do para lateral frontal alternado manual linear superman arnold bradford zottman
  zercher jefferson pallof janda gironda conan frankenstein atlas anterior posterior diagonal triceps biceps quadriceps
  flexor iliotibial sumo deficit cone judo carioca anti powerlifting medicine ball bosu`.split(/\s+/));
const originals = (globals.EXERCISES || []).map((item) => `${item.name} ${item.id}`);
const ENGLISH = new Set(originals.flatMap(wordsOf).filter((w) => !/^\d+$/.test(w) && !HOMOGRAPHS.has(w)));
const strayEnglish = (list) => list.map((item) => [item.id, shown(item), wordsOf(shown(item)).filter((w) => ENGLISH.has(w) && !ALLOWED.has(w))])
  .filter(([, , bad]) => bad.length).map(([id, name, bad]) => `${id}: ${name} (${bad.join(", ")})`);

describe("nomes dos exercícios", () => {
  it("nenhum exercício com vídeo tem inglês fora da lista permitida", () => {
    const clips = items.filter((item) => item.clip);
    expect(clips.length).toBeGreaterThan(150);
    expect(strayEnglish(clips)).toEqual([]);
  });

  it("o mesmo vale para o resto do catálogo", () => {
    expect(strayEnglish(items)).toEqual([]);
  });

  it("nenhum nome de tradução automática chega à tela", () => {
    expect(items.filter((item) => item.machineTranslated && !NAMES[item.id] && !ALIASES[item.id]).map((item) => item.id)).toEqual([]);
  });

  it("não há dois exercícios com o mesmo nome", () => {
    const seen = new Map();
    for (const item of items) { const key = wordsOf(shown(item)).join(" "); seen.set(key, [...(seen.get(key) || []), item.id]); }
    expect([...seen].filter(([, ids]) => ids.length > 1)).toEqual([]);
  });

  it("o arquivo só tem ids do catálogo, sem linha repetida, e nomes bem escritos", () => {
    expect(Object.keys(NAMES).filter((id) => !catalog.has(id))).toEqual([]);
    const ids = [...read("nomes-pt.js").matchAll(/^\s*"([^"]+)": "/gm)].map((m) => m[1]);
    expect(ids).toHaveLength(Object.keys(NAMES).length);
    expect(Object.entries(NAMES).filter(([, name]) => name !== name.trim() || !/^[A-ZÁÂÉÊÍÓÔÚ0-9]/.test(name) || /[."]|\s{2}/.test(name) || name.length > 65)).toEqual([]);
  });

  it("apelido e arquivo de nomes não se contradizem", () => {
    expect(Object.keys(ALIASES).filter((id) => NAMES[id] && NAMES[id] !== ALIASES[id])).toEqual([]);
  });
});

describe("busca pelos nomes", () => {
  const finds = (id, query) => wordsOf(query).every((word) => searchText(catalog.get(id)).includes(word));

  it("acha pelo nome novo, pelo antigo e pelo inglês", () => {
    expect(shown(catalog.get("Incline_Dumbbell_Press"))).toBe("Supino inclinado com halteres");
    expect(finds("Incline_Dumbbell_Press", "supino inclinado halteres")).toBe(true);
    expect(finds("Incline_Dumbbell_Press", "Incline halteres Press")).toBe(true);
    expect(finds("Incline_Dumbbell_Press", "incline dumbbell press")).toBe(true);
    expect(finds("Lying_Leg_Curls", "Curls de Perna Mentida")).toBe(true);
  });

  it("vale para todos os nomes trocados", () => {
    const broken = Object.keys(NAMES).filter((id) => {
      const old = globals.GYM_EXERCISES_PT[id]?.[0] ?? "";
      const english = (globals.EXERCISES || []).find((item) => item.id === id)?.name ?? "";
      const wger = (globals.WGER_EXERCISES || []).find((item) => item.id === id)?.name ?? "";
      return ![NAMES[id], old, english, wger].every((text) => finds(id, text));
    });
    expect(broken).toEqual([]);
  });

  it("nome antigo em nota, CSV ou ficha recebida ainda acha o exercício; o nome atual vem primeiro", () => {
    expect(findByName("Curls de Perna Mentida", items).id).toBe("Lying_Leg_Curls");
    expect(findByName("supino inclinado com halteres", items).id).toBe("Incline_Dumbbell_Press");
    expect(findByName("Lying Leg Curls", items).id).toBe("Lying_Leg_Curls");
    expect(findByName("não existe", items)).toBeUndefined();
    const pair = [{ id: "a", name: "Novo A", oldName: "Remada" }, { id: "b", name: "Remada" }];
    expect(findByName("Remada", pair).id).toBe("b");
  });

  it("trocar o nome não muda o padrão de movimento usado nas substituições", () => {
    const before = mergeCatalog({ ...globals, GYM_NOMES_PT: undefined });
    expect(items.filter((item) => movementPattern(item) !== movementPattern(before.get(item.id))).map((item) => item.id)).toEqual([]);
  });
});
