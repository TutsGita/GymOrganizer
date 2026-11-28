// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "preact";
import fixture from "./fixtures/legacy-v1.json";
import { migrateV1toV2 } from "../src/data/migrations/v1-to-v2.js";
import { ProfileScreen } from "../src/features/profile/screen.jsx";

describe("Perfil com mapa muscular", () => {
  it("mostra frente e costas e destaca só os músculos do perfil", () => {
    const { profiles, sessions } = migrateV1toV2(fixture);
    const root = document.createElement("div");
    render(<ProfileScreen profiles={profiles} activeProfileId="personal" sessions={sessions} now={1764320000000} />, root);
    expect(root.querySelector("h1").textContent).toBe("Pessoa A");
    expect(root.querySelectorAll(".body-map svg")).toHaveLength(2);
    const lit = [...root.querySelectorAll(".body-map path")].filter((p) => p.getAttribute("data-level") !== "0").map((p) => p.dataset.region);
    expect(lit.some((r) => r.startsWith("chest-"))).toBe(true);
    expect(lit.some((r) => r.startsWith("triceps-"))).toBe(true);
    // Quadríceps foi treinado só pela Pessoa B.
    expect(lit.some((r) => r.startsWith("quads-"))).toBe(false);
    expect(root.textContent).toContain("Maior foco: peito, tríceps");
  });
});
