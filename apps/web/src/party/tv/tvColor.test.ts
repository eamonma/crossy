// The TV's people colours: the roster's night variants, the darker ones lifted for a dark room
// three metres away, and the cast key's resting names, quieter than lit and never faint.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IDENTITY_ROSTER, identityColor } from "../../ui/identityRoster";
import {
  LIGHTNESS_FLOOR,
  RESTING_MIN_CONTRAST,
  TV_GROUND,
  contrast,
  oklch,
  oklab,
  restingName,
  tvColor,
} from "./tvColor";

/** A wire colour for each slot: the slot index itself as #RRGGBB buckets to that slot. */
const wire = (slot: number) => `#${slot.toString(16).padStart(6, "0")}`;
const slots = IDENTITY_ROSTER.map((s, i) => ({ ...s, wire: wire(i) }));

describe("the TV's people colours", () => {
  it("the ground the contrast is measured on is tv.css's", () => {
    const css = readFileSync(new URL("./tv.css", import.meta.url), "utf8");
    expect(css).toContain(`--tv-ground: ${TV_GROUND};`);
  });

  it("every slot reads at least the floor's lightness on the TV; one already lighter is the roster's own", () => {
    for (const s of slots) {
      const tv = tvColor(s.wire);
      expect(oklch(tv).l, s.name).toBeGreaterThanOrEqual(
        LIGHTNESS_FLOOR - 0.005,
      );
      if (oklch(s.dark).l >= LIGHTNESS_FLOOR) expect(tv, s.name).toBe(s.dark);
    }
  });

  it("Ivo's cobalt, the darkest blue on the board, is lifted", () => {
    const cobalt = slots.find((s) => s.name === "cobalt")!;
    expect(tvColor(cobalt.wire)).not.toBe(cobalt.dark);
    expect(oklch(tvColor(cobalt.wire)).l).toBeGreaterThan(oklch(cobalt.dark).l);
  });

  it("a lift keeps the person: the same hue, and no two people closer than the roster's own closest pair", () => {
    for (const s of slots) {
      const was = oklch(s.dark).h;
      const now = oklch(tvColor(s.wire)).h;
      const d = Math.abs(((now - was + 540) % 360) - 180);
      expect(d, s.name).toBeLessThan(1.5);
    }
    const dist = (a: string, b: string) => {
      const x = oklab(a);
      const y = oklab(b);
      return Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
    };
    let roster = Infinity;
    let tv = Infinity;
    for (let i = 0; i < slots.length; i++)
      for (let j = i + 1; j < slots.length; j++) {
        roster = Math.min(roster, dist(slots[i]!.dark, slots[j]!.dark));
        tv = Math.min(
          tv,
          dist(tvColor(slots[i]!.wire), tvColor(slots[j]!.wire)),
        );
      }
    expect(tv).toBeGreaterThanOrEqual(roster * 0.95);
  });

  it("only the TV lifts: the phones' night colours are the roster's", () => {
    for (const s of slots) expect(identityColor(s.wire, true)).toBe(s.dark);
  });

  it("a malformed wire colour is painted as given", () => {
    expect(tvColor("red")).toBe("red");
  });
});

describe("the cast key's resting names", () => {
  it(`read from three metres: at least ${RESTING_MIN_CONTRAST}:1 on the TV ground for every slot, and quieter than lit`, () => {
    for (const s of slots) {
      const lit = tvColor(s.wire);
      const rest = restingName(lit);
      const restC = contrast(rest, TV_GROUND);
      const litC = contrast(lit, TV_GROUND);
      expect(restC, s.name).toBeGreaterThanOrEqual(RESTING_MIN_CONTRAST);
      expect(litC / restC, s.name).toBeGreaterThanOrEqual(1.25);
    }
  });
});
