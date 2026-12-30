// The mark and the lockup, held to what the generator emits (docs/design/logo/generate.py).
import { describe, expect, it } from "vitest";
import { lockupSvg } from "./brand";

describe("the lockup's mark is Crosstopher asleep (brand.md)", () => {
  // The asleep lockup's mark as generate.py emits it (docs/design/logo/asleep/lockup-*.svg): the
  // 32 box drawn at 24, the gold cell, (dark) the moonlit copy, then him.
  const ASLEEP = {
    light:
      '<g transform="scale(0.75)">' +
      '<rect x="13.7" y="6.5" width="18" height="18" rx="3.06" transform="rotate(4 22.7 15.5)" fill="#D9A43A"/>' +
      '<rect x="0.6" y="5.4" width="23.2" height="23.2" rx="3.944" transform="rotate(-5 12.2 17)" fill="#17161A"/>' +
      "</g>",
    dark:
      '<g transform="scale(0.75)">' +
      '<rect x="13.7" y="6.5" width="18" height="18" rx="3.06" transform="rotate(4 22.7 15.5)" fill="#D9A43A"/>' +
      '<rect x="0.4747" y="4.2468" width="23.2" height="23.2" rx="3.944" transform="rotate(-6.2 12.0747 15.8468)" fill="#EDEAE2"/>' +
      '<rect x="0.6" y="5.4" width="23.2" height="23.2" rx="3.944" transform="rotate(-5 12.2 17)" fill="#0C0B10"/>' +
      "</g>",
  } as const;
  /** The retired 3x3 grid mark's tells: its grid lines (light) and its bone plates (dark). */
  const GRID_LINES = "M8 0v24M16 0v24M0 8h24M0 16h24";
  const GRID_PLATE = '<rect width="7.375" height="7.375"';

  it("draws the asleep mark, light and dark, verbatim from the generator, and never the grid mark", () => {
    for (const ground of ["light", "dark"] as const) {
      const { svg } = lockupSvg(0, 0, 24, ground);
      expect(svg, ground).toContain(ASLEEP[ground]);
      expect(svg, ground).not.toContain(GRID_LINES);
      expect(svg, ground).not.toContain(GRID_PLATE);
    }
  });

  it("keeps the lockup's band: mark 24, gap 6, the wordmark after it, and the same width", () => {
    const { svg, width } = lockupSvg(10, 20, 48, "light");
    expect(width).toBeCloseTo((24 + 6 + 53.0415) * 2, 6);
    expect(svg.startsWith('<g transform="translate(10 20) scale(2)">')).toBe(
      true,
    );
    expect(svg.indexOf(ASLEEP.light)).toBeLessThan(
      svg.indexOf('<g transform="translate(30 0)">'),
    );
  });
});
