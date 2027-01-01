import { describe, expect, it } from "vitest";
import fixture from "./fixtures/legacy-v1.json";
import { BODY_MAP_VIEWS } from "../src/ui/body-map-data.js";
import { migrateV1toV2 } from "../src/data/migrations/v1-to-v2.js";
import { MUSCLE_NAMES, muscleFocus, muscleLevels, muscleTally, regionLevel } from "../src/domain/muscles.js";

const { sessions } = migrateV1toV2(fixture);

describe("mapa muscular por perfil", () => {
  it("conta só as séries concluídas do perfil", () => {
    const mine = muscleTally(sessions, { profileId: "personal" });
    expect(Object.fromEntries(mine)).toEqual({ chest: { primary: 5, secondary: 0 }, triceps: { primary: 3, secondary: 0 } });
    const other = muscleTally(sessions, { profileId: "scale-1700000200000-x9y8z7" });
    expect(Object.fromEntries(other)).toEqual({ quadriceps: { primary: 3, secondary: 0 } });
  });

  it("respeita o período", () => {
    const recent = muscleTally(sessions, { profileId: "personal", since: 1764000000000 });
    expect(recent.get("chest").primary).toBe(3);
  });

  it("usa o catálogo para os secundários", () => {
    const lookup = (id) => (id === "Barbell_Bench_Press_-_Medium_Grip" ? { primaryMuscles: ["chest"], secondaryMuscles: ["shoulders", "triceps"] } : null);
    const tally = muscleTally(sessions, { profileId: "personal", lookup });
    expect(tally.get("shoulders")).toEqual({ primary: 0, secondary: 5 });
    expect(tally.get("triceps")).toEqual({ primary: 3, secondary: 5 });
  });

  it("ignora séries de aquecimento", () => {
    const warm = [{ profileId: "p", ended: 1, records: [{ id: "x", primaryMuscles: ["chest"], sets: [{ kind: "warmup" }, { kind: "normal" }] }] }];
    expect(muscleTally(warm, { profileId: "p" }).get("chest").primary).toBe(1);
  });

  it("gera níveis de 1 a 4 e colore as regiões certas", () => {
    const levels = muscleLevels(muscleTally(sessions, { profileId: "personal" }));
    expect(levels.get("chest")).toBe(4);
    expect(levels.get("triceps")).toBe(3);
    expect(regionLevel("chest-upper-left", levels)).toBe(4);
    expect(regionLevel("quads-left", levels)).toBe(0);
  });
});

describe("miniatura do músculo", () => {
  it("cada músculo do catálogo acende ao menos uma região na vista escolhida", () => {
    const dark = Object.keys(MUSCLE_NAMES).filter((muscle) => {
      const focus = muscleFocus([muscle]);
      return !BODY_MAP_VIEWS[focus.view].some(([id]) => focus.isOn(id));
    });
    expect(dark).toEqual([]);
  });
  it("o primeiro músculo escolhe a vista; os outros acendem se aparecem nela", () => {
    const focus = muscleFocus(["chest", "biceps"]);
    expect(focus.view).toBe(0);
    expect(focus.isOn("chest-upper-left") && focus.isOn("biceps-left")).toBe(true);
    expect(focus.isOn("quads-left")).toBe(false);
    expect(muscleFocus(["hamstrings"]).view).toBe(1);
  });
  it("sem músculo definido devolve null", () => {
    expect(muscleFocus([])).toBeNull();
    expect(muscleFocus(undefined)).toBeNull();
    expect(muscleFocus(["desconhecido"])).toBeNull();
  });
});
