// Vídeos offline: a lista gerada aponta para arquivos e exercícios que existem, e o catálogo os expõe.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mergeCatalog, rankResults, videoPage } from "../src/catalog/catalog.js";

const ASSETS = new URL("../../app/src/main/assets/", import.meta.url);
const globals = {};
for (const file of ["catalog.js", "wger-catalog.js", "catalog-pt.js", "wger-videos.js", "commons-videos.js", "exercise-media.js", "offline-videos.js"]) {
  new Function("window", `${readFileSync(new URL(file, ASSETS), "utf8")};if (typeof EXERCISES !== "undefined") window.EXERCISES = EXERCISES;`)(globals);
}
const catalog = mergeCatalog(globals);

describe("vídeos offline", () => {
  const clips = Object.entries(globals.GYM_OFFLINE_VIDEOS.clips);

  it("cada vídeo tem exercício, arquivo e miniatura", () => {
    expect(clips.length).toBeGreaterThan(150);
    const broken = clips.filter(([id, slug]) => !catalog.has(id) || !existsSync(new URL(`videos/${slug}.mp4`, ASSETS)) || !existsSync(new URL(`photos/galaxy-${slug}.webp`, ASSETS)));
    expect(broken).toEqual([]);
  });

  it("o exercício ganha o vídeo e a miniatura do mesmo vídeo", () => {
    const item = catalog.get("Barbell_Bench_Press_-_Medium_Grip");
    expect(item.clip).toBe("barbell-bench-press.mp4");
    expect(item.images[0]).toBe("galaxy-barbell-bench-press.webp");
    expect(item.imageCredits[0].license).toBe("CC0 1.0");
    expect(item.imageCredits).toHaveLength(item.images.length);
  });

  it("não repete a miniatura que já vinha do mesmo vídeo", () => {
    const { images } = catalog.get("Seated_Leg_Curl");
    expect(new Set(images).size).toBe(images.length);
  });
});

describe("mesclagem sem vídeos", () => {
  it("funciona sem a lista de vídeos offline", () => {
    const map = mergeCatalog({ EXERCISES: [{ id: "x", name: "X" }] });
    expect(map.get("x").clip).toBeUndefined();
  });
});

describe("página do vídeo externo", () => {
  it("usa só endereços que o Android deixa abrir", () => {
    expect(videoPage({ url: "https://wger.de/media/exercise-video/46/a.MOV" })).toBe("https://wger.de/media/exercise-video/46/a.MOV");
    expect(videoPage({ url: "https://upload.wikimedia.org/a.webm", source: "https://commons.wikimedia.org/wiki/File:a.webm" })).toBe("https://commons.wikimedia.org/wiki/File:a.webm");
    expect(videoPage(undefined)).toBeNull();
  });
});

describe("ordem da busca", () => {
  it("nome que começa com a busca, depois quem tem vídeo, depois foto", () => {
    const items = [{ id: "a", name: "Remada" }, { id: "b", name: "Supino A" }, { id: "c", name: "Supino B", images: ["f"] }, { id: "d", name: "Supino C", clip: "v.mp4", images: ["f"] }];
    expect(rankResults(items, "supino").map((i) => i.id)).toEqual(["d", "c", "b", "a"]);
  });
});
