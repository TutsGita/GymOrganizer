import { describe, expect, it } from "vitest";
import { hex6 } from "../src/app/theme.js";

// O compilador encurta #ffffff para #fff, e o Android só aceita a forma de 6 dígitos.
describe("hex6", () => {
  it("devolve sempre 6 dígitos", () => {
    expect(hex6(" #fff")).toBe("#ffffff");
    expect(hex6("#1aF")).toBe("#11aaFF");
    expect(hex6("#0c1016")).toBe("#0c1016");
    expect(hex6("#4aa3ff80")).toBe("#4aa3ff");
  });
});
