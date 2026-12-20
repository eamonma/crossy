// The TV page's rows of goes (ScreeningPage.tsx) ride a track, as Story's page does on the phone:
// the row on the playhead is kept near the line, and the track glides one row at a time. Every
// row is one pitch tall and the box holds a whole number of them, so at rest no row is cut at the
// box's edge, and no row is ever hidden or shown by itself: nothing blinks.
import { describe, expect, it } from "vitest";
import { rowTrack } from "./pageRows";

describe("the rows' track", () => {
  it("the box holds a whole number of rows, at least one", () => {
    expect(rowTrack(10, 50, 260, 0)).toMatchObject({ fits: 5, height: 250 });
    expect(rowTrack(10, 50, 30, 0)).toMatchObject({ fits: 1, height: 50 });
  });

  it("a list that fits never moves, wherever the playhead is", () => {
    for (let t = 0; t < 4; t++) expect(rowTrack(4, 50, 260, t).first).toBe(0);
  });

  it("keeps the playing row in the box, near the line, for every row of a long word", () => {
    const n = 33;
    for (let t = 0; t < n; t++) {
      const { first, fits } = rowTrack(n, 50, 400, t);
      expect(t).toBeGreaterThanOrEqual(first);
      expect(t).toBeLessThan(first + fits);
    }
    // Mid-list the playing row stands on the line, the next goes in sight under it.
    const mid = rowTrack(n, 50, 400, 16);
    expect(16 - mid.first).toBe(Math.floor((mid.fits - 1) * 0.4));
  });

  it("never runs past the list's end: the last rows fill the box", () => {
    const { first, fits } = rowTrack(33, 50, 400, 32);
    expect(first + fits).toBe(33);
  });

  it("glides one row at a time as the playhead steps on, never jumping a row", () => {
    let was = rowTrack(33, 50, 400, 0).first;
    for (let t = 1; t < 33; t++) {
      const now = rowTrack(33, 50, 400, t).first;
      expect(now - was).toBeGreaterThanOrEqual(0);
      expect(now - was).toBeLessThanOrEqual(1);
      was = now;
    }
  });

  it("rests on a whole row: the track is moved by whole pitches only", () => {
    for (let t = 0; t < 33; t++) {
      const { y } = rowTrack(33, 47.5, 400, t);
      expect(y / 47.5).toBe(Math.round(y / 47.5));
    }
  });

  it("an unmeasured list stands still", () => {
    expect(rowTrack(5, 0, 400, 3)).toMatchObject({ first: 0, y: 0 });
  });
});
