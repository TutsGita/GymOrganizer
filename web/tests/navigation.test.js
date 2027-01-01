// Quatro abas: Treinar, Exercícios, Progresso e Saúde. Voltar termina em Treinar.
import { beforeEach, describe, expect, it } from "vitest";
import { TABS, back, currentPage, nav, open, openIn, switchTab } from "../src/app/router.js";

globalThis.window ??= {}; // o roteador só usa window.scrollTo?.()

beforeEach(() => { nav.value = { tab: "train", stacks: Object.fromEntries(TABS.map((t) => [t, [{ name: t }]])) }; });

describe("navegação", () => {
  it("tem quatro abas e começa em Treinar", () => {
    expect(TABS).toEqual(["train", "library", "progress", "health"]);
    expect(currentPage().name).toBe("train");
  });

  it("Voltar desempilha, vai para Treinar e só então sai do app", () => {
    openIn("progress", "session", { id: "s1" });
    expect(back()).toBe(true);
    expect(currentPage().name).toBe("progress");
    expect(back()).toBe(true);
    expect(currentPage().name).toBe("train");
    expect(back()).toBe(false);
  });

  it("perfil abre por cima da aba atual e volta para ela", () => {
    switchTab("health");
    open("profile");
    expect(currentPage().name).toBe("profile");
    back();
    expect(currentPage().name).toBe("health");
  });
});
