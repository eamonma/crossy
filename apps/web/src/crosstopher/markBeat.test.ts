// The header mark's join beat: his eyes open on the flat mark, blink once, close, and the mark is
// as it was; the whole beat about a second. The blink is vectors/crosstopher/blink.json's.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MARK_BEAT, markBeat } from "./markBeat";

const here = dirname(fileURLToPath(import.meta.url));
const blinkCases = JSON.parse(
  readFileSync(
    join(here, "../../../../vectors/crosstopher/blink.json"),
    "utf8",
  ),
) as { when: { t: number }; then: { amount: number } }[];

describe("the header mark's join beat", () => {
  it("lasts about a second", () => {
    expect(MARK_BEAT.doneMs).toBeGreaterThanOrEqual(800);
    expect(MARK_BEAT.doneMs).toBeLessThanOrEqual(1200);
  });

  it("begins and ends as the mark always is: shut, and nothing drawn", () => {
    for (const t of [-5, 0, MARK_BEAT.doneMs, MARK_BEAT.doneMs + 100]) {
      expect(markBeat(t).alpha, `${t} ms`).toBe(0);
      expect(markBeat(t).lids, `${t} ms`).toBe(1);
    }
  });

  it("opens fully before the blink and stays open after it, until the close", () => {
    expect(markBeat(MARK_BEAT.openMs)).toEqual({ lids: 0, alpha: 1 });
    expect(markBeat(MARK_BEAT.blinkAt - 1)).toEqual({ lids: 0, alpha: 1 });
    expect(markBeat(MARK_BEAT.blinkAt + 234)).toEqual({ lids: 0, alpha: 1 });
    expect(markBeat(MARK_BEAT.closeAt - 1)).toEqual({ lids: 0, alpha: 1 });
  });

  it("blinks once, exactly as blink.json says", () => {
    for (const c of blinkCases) {
      if (c.when.t < 0 || c.when.t > 234) continue;
      const b = markBeat(MARK_BEAT.blinkAt + c.when.t);
      expect(b.lids, `${c.when.t} ms into the blink`).toBeCloseTo(
        c.then.amount,
        9,
      );
      expect(b.alpha).toBe(1);
    }
    // Once: between fully open and the close, the lids meet one time.
    let meets = 0;
    let shut = false;
    for (let t = MARK_BEAT.openMs; t < MARK_BEAT.closeAt; t += 1) {
      const now = markBeat(t).lids >= 1 - 1e-9;
      if (now && !shut) meets += 1;
      shut = now;
    }
    expect(meets).toBe(1);
  });

  it("never jumps: the lids and the ink move continuously through the beat", () => {
    let prev = markBeat(0);
    for (let t = 1; t <= MARK_BEAT.doneMs; t += 1) {
      const b = markBeat(t);
      expect(Math.abs(b.lids - prev.lids), `${t} ms`).toBeLessThan(0.05);
      expect(Math.abs(b.alpha - prev.alpha), `${t} ms`).toBeLessThan(0.05);
      prev = b;
    }
  });
});
