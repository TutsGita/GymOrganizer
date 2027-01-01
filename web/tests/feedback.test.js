// Vibração: respeita o ajuste e não quebra onde o aparelho não vibra.
import { afterEach, describe, expect, it, vi } from "vitest";
import { data } from "../src/data/store.js";
import { feedbackOn, vibrate } from "../src/app/feedback.js";

const withSetting = (value) => { data.value = { ...data.value, settings: value === undefined ? [] : [{ key: "feedback", value }] }; };

describe("resposta ao toque", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("vem ligada e some quando a pessoa desliga", () => {
    withSetting(undefined);
    expect(feedbackOn()).toBe(true);
    withSetting(false);
    expect(feedbackOn()).toBe(false);
  });

  it("só vibra ligada", () => {
    const spy = vi.fn();
    vi.stubGlobal("navigator", { vibrate: spy });
    withSetting(false);
    vibrate(30);
    expect(spy).not.toHaveBeenCalled();
    withSetting(true);
    vibrate(30);
    expect(spy).toHaveBeenCalledWith(30);
  });

  it("sem suporte a vibração não dá erro", () => {
    withSetting(true);
    vi.stubGlobal("navigator", {});
    expect(() => vibrate(30)).not.toThrow();
  });
});
