// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "preact";
import fixture from "./fixtures/legacy-v1.json";
import { migrateV1toV2 } from "../src/data/migrations/v1-to-v2.js";
import { data } from "../src/data/store.js";
import { ProfileScreen } from "../src/features/profile/screen.jsx";
import { ProgressScreen } from "../src/features/progress/screen.jsx";

describe("Progresso com mapa muscular", () => {
  it("mostra frente e costas e destaca só os músculos do perfil", () => {
    data.value = migrateV1toV2(fixture);
    const root = document.createElement("div");
    render(<ProgressScreen now={1764320000000} />, root);
    expect(root.querySelectorAll(".body-map svg")).toHaveLength(2);
    const lit = [...root.querySelectorAll(".body-map path")].filter((p) => p.getAttribute("data-level") !== "0").map((p) => p.dataset.region);
    expect(lit.some((r) => r.startsWith("chest-"))).toBe(true);
    expect(lit.some((r) => r.startsWith("triceps-"))).toBe(true);
    // Quadríceps foi treinado só pela Pessoa B.
    expect(lit.some((r) => r.startsWith("quads-"))).toBe(false);
    expect(root.textContent).toContain("Maior foco: peito, tríceps");
  });

  it("o Perfil abre com o nome do perfil ativo", () => {
    data.value = migrateV1toV2(fixture);
    const root = document.createElement("div");
    render(<ProfileScreen now={1764320000000} />, root);
    expect(root.querySelector(".profile-name").textContent).toBe("Pessoa A");
  });
});
