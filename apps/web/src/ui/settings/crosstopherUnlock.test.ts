// The hidden looks' unlock (design/settings/UX.md, "Appearance"): Crosstopher at the foot of the
// Colours rows, tapped five times, each within two seconds of the last. He grows more uneasy with
// every tap and looks away on the fifth, when the hidden looks arrive. A pause longer than two
// seconds starts the count again. Pure: the clock is the caller's.
import { describe, expect, it } from "vitest";
import {
  UNLOCK_TAPS,
  UNLOCK_WINDOW_MS,
  expressionAfter,
  restingFace,
  tapCrosstopher,
  type Taps,
} from "./crosstopherUnlock";

const tapsAt = (times: number[]): Taps =>
  times.reduce<Taps>((taps, at) => tapCrosstopher(taps, at), {
    count: 0,
    at: null,
  });

describe("the unlock: five taps on Crosstopher, each within two seconds", () => {
  it("is five taps in a two second window", () => {
    expect(UNLOCK_TAPS).toBe(5);
    expect(UNLOCK_WINDOW_MS).toBe(2000);
  });

  it("five quick taps unlock", () => {
    expect(tapsAt([0, 400, 800, 1200, 1600]).count).toBe(5);
  });

  it("four taps do not", () => {
    expect(tapsAt([0, 400, 800, 1200]).count).toBe(4);
  });

  it("four taps and a pause do not count: the fifth after the pause starts again", () => {
    expect(tapsAt([0, 400, 800, 1200, 1200 + 2001]).count).toBe(1);
  });

  it("each tap may come up to two seconds after the last", () => {
    expect(tapsAt([0, 2000, 4000, 6000, 8000]).count).toBe(5);
  });
});

describe("his face across the taps: more uneasy each time, then he looks away", () => {
  it("rests looking away while the pair is unlocked", () => {
    expect(restingFace(true)).toBe("away");
    expect(restingFace(false)).toBe("watching");
  });

  it("rests watching, grows uneasy tap by tap, and looks away on the fifth", () => {
    const faces = [0, 1, 2, 3, 4, 5].map(expressionAfter);
    expect(faces[0]).toBe("watching");
    expect(faces[5]).toBe("away");
    expect(new Set(faces).size).toBe(6);
    expect(faces.slice(1, 5)).toEqual([
      "curious",
      "side-eye",
      "worried",
      "shy",
    ]);
  });
});
