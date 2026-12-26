// The twelve colours of vectors/identity/roster.json, held apart from each other. The clients' copies
// are pinned to the same file by their own tests; this suite is about the colours themselves.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SLOT_COUNT } from "./room-colors";

const here = dirname(fileURLToPath(import.meta.url));
const { slots } = JSON.parse(
  readFileSync(resolve(here, "../../../vectors/identity/roster.json"), "utf-8"),
) as {
  slots: { slot: number; name: string; light: string; dark: string }[];
};

/** The least distance between two people's colours, in OKLab. */
const APART = 0.12;

/** OKLab from `#RRGGBB`, by Ottosson's reference constants. */
function oklab(hex: string): readonly [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

describe("vectors/identity/roster.json: twelve colours, told apart (DESIGN.md §8, D28)", () => {
  it("holds twelve slots in order, each a name of its own and two #RRGGBB values", () => {
    expect(slots.map((s) => s.slot)).toEqual(
      Array.from({ length: SLOT_COUNT }, (_, i) => i),
    );
    expect(new Set(slots.map((s) => s.name)).size).toBe(SLOT_COUNT);
    for (const s of slots)
      for (const hex of [s.light, s.dark])
        expect(hex, s.name).toMatch(/^#[0-9A-F]{6}$/);
  });

  for (const ground of ["light", "dark"] as const)
    it(`no two colours are closer than ${APART} in OKLab on a ${ground} ground`, () => {
      const close: string[] = [];
      for (const a of slots)
        for (const b of slots) {
          if (a.slot >= b.slot) continue;
          const [x, y] = [oklab(a[ground]), oklab(b[ground])];
          const d = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
          if (d < APART) close.push(`${a.name} and ${b.name}: ${d.toFixed(3)}`);
        }
      expect(close).toEqual([]);
    });
});
