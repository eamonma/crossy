// How much of a scrolled list's edges fade: never more than is left to scroll past that edge, so
// there is no fade at an end and none on a list that fits.
import { describe, expect, it } from "vitest";
import { edgeFade, inFade } from "./edge-fade";

const HEIGHT = 529;
const at = (scrollTop: number, scrollHeight = 1000) =>
  edgeFade({ scrollTop, clientHeight: HEIGHT, scrollHeight });

describe("a list's fades", () => {
  it("a list that fits has none", () => {
    expect(at(0, HEIGHT)).toEqual({ top: 0, bottom: 0 });
    expect(at(0, 100)).toEqual({ top: 0, bottom: 0 });
  });

  it("at rest only the bottom fades, and at the end only the top", () => {
    expect(at(0)).toEqual({ top: 0, bottom: 64 });
    expect(at(1000 - HEIGHT)).toEqual({ top: 40, bottom: 0 });
  });

  it("in between both do, and near an end the fade is what is left", () => {
    expect(at(200)).toEqual({ top: 40, bottom: 64 });
    expect(at(12)).toEqual({ top: 12, bottom: 64 });
    expect(at(1000 - HEIGHT - 20)).toEqual({ top: 40, bottom: 20 });
  });

  it("a bounce past either end, or a fraction of a pixel left, is still an end", () => {
    expect(at(-30).top).toBe(0);
    expect(at(1000 - HEIGHT + 30).bottom).toBe(0);
    expect(at(1000 - HEIGHT - 0.5).bottom).toBe(0);
    expect(at(0.5).top).toBe(0);
  });

  it("a very short list keeps most of itself clear", () => {
    const fade = edgeFade({
      scrollTop: 200,
      clientHeight: 120,
      scrollHeight: 1000,
    });
    expect(fade).toEqual({ top: 24, bottom: 30 });
  });
});

describe("a row that must stay whole", () => {
  const fade = { top: 40, bottom: 64 };
  it("is in the fade when any of it is", () => {
    expect(inFade({ top: 20, height: 32 }, HEIGHT, fade)).toBe(true);
    expect(inFade({ top: HEIGHT - 80, height: 32 }, HEIGHT, fade)).toBe(true);
  });
  it("and is not when it stands clear of both", () => {
    expect(inFade({ top: 40, height: 32 }, HEIGHT, fade)).toBe(false);
    expect(inFade({ top: HEIGHT - 96, height: 32 }, HEIGHT, fade)).toBe(false);
  });
});
