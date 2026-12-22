import { describe, expect, it } from "vitest";
import type { BuildResult, FillResult } from "../contracts";
import { recordedRun } from "./recorded/runs.test-util";
import type { RunName } from "./recorded/runs.test-util";
import { planPart, Replay } from "./replay";

const open = (name: RunName) => {
  const run = recordedRun(name);
  const shape = { cols: run.pattern[0]!.length, rows: run.pattern.length };
  const log = { chunks: run.chunks.map(({ chunk }) => chunk) };
  return { run, replay: new Replay(shape, log, new Map()) };
};
/** Play to the end, a frame at a time. Returns how long it took and everything that was said. */
function watch(replay: Replay) {
  const said: string[] = [];
  let skipped = false;
  let ms = 0;
  replay.state.subscribe(() => {
    const { sentence, skipping } = replay.state.read();
    if (sentence !== said.at(-1)) said.push(sentence);
    if (skipping !== null) skipped = true;
  });
  for (; !replay.state.read().over && ms < 60_000; ms += 16) replay.tick(16);
  return { ms, said, skipped };
}
const letters = ({ scene }: Replay) =>
  [...scene.letter].map((code) =>
    code === 0 ? "" : String.fromCharCode(code),
  );

describe("the plan of a replay", () => {
  it("is all at reading speed when it fits", () => {
    const plan = planPart(4, () => 100, { head: 250, tail: 250, middle: 50 });
    expect([...plan.due]).toEqual([0, 100, 200, 300]);
    expect(plan.quick[0]).toBe(plan.quick[1]);
  });
  it("is quick in the middle, and no step is left out or out of order", () => {
    const plan = planPart(100, () => 100, { head: 300, tail: 200, middle: 95 });
    expect(plan.quick).toEqual([3, 98]);
    expect(plan.ms).toBe(300 + 95 + 200);
    for (let i = 1; i < 100; i++)
      expect(plan.due[i]).toBeGreaterThan(plan.due[i - 1]!);
  });
});

describe.each(["fifteen", "twentyOne", "buildEleven", "buildFifteen"] as const)(
  "the replay of %s",
  (name) => {
    it("takes about eight seconds and ends on the grid that was found", () => {
      const { run, replay } = open(name);
      const { ms, said } = watch(replay);
      expect(ms).toBeGreaterThan(4000);
      expect(ms).toBeLessThan(11_000);
      expect(said.at(-1)).toBe("Every entry is filled.");
      const shown = letters(replay);
      const squares =
        "squares" in run.result
          ? (run.result as FillResult).squares
          : [...(run.result as BuildResult).pattern!.join("")].flatMap(
              (c, i) => (c === "#" ? [] : [[i, c] as const]),
            );
      for (const [square, letter] of squares)
        if (shown[square] !== "") expect(shown[square]).toBe(letter);
      const empty = squares.filter(([square]) => shown[square] === "");
      // Only the theme entries' squares: their letters are on the cards.
      expect(empty.length).toBe(
        run.themeEntries.length === 0
          ? 0
          : new Set(
              (run.result as BuildResult).places!.flatMap(
                ({ row, col, dir }, i) =>
                  [...run.themeEntries[i]!].map((_, k) =>
                    dir === "across"
                      ? row * run.pattern.length + col + k
                      : (row + k) * run.pattern.length + col,
                  ),
              ),
            ).size,
      );
    });
  },
);

describe("a replay in hand", () => {
  it("says so while it skips the middle of a long run", () => {
    const { replay } = open("twentyOne");
    expect(watch(replay).skipped).toBe(true);
  });

  it("says one plain sentence for a dead end", () => {
    const { replay } = open("fifteen");
    const dead = watch(replay).said.filter((s) => s.includes("Trying another"));
    expect(dead.length).toBeGreaterThan(0);
    expect(dead[0]).toMatch(
      /^With [A-Z]+ at \d+ (Across|Down), \d+ (Across|Down) can.t be filled\. Trying another word\.$/,
    );
  });

  it("holds still when paused, and goes a step at a time", () => {
    const { replay } = open("small");
    replay.next();
    const { sentence, playing } = replay.state.read();
    expect(playing).toBe(false);
    expect(sentence).toMatch(/ is next, with [\d,]+ words that fit\.$/);
    for (let i = 0; i < 200; i++) replay.tick(16);
    expect(replay.state.read().sentence).toBe(sentence);
    replay.next();
    expect(replay.state.read().sentence).not.toBe(sentence);
    replay.play();
    expect(watch(replay).said.at(-1)).toBe("Every entry is filled.");
  });

  it("can be stepped all the way to the end", () => {
    const { replay } = open("buildEleven");
    let steps = 0;
    while (!replay.state.read().over && steps < 5000) {
      replay.next();
      steps++;
    }
    expect(replay.state.read().sentence).toBe("Every entry is filled.");
  });
});
