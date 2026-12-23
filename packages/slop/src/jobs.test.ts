import { levelFaults, SLOP_LEVELS } from "@crossy/protocol";
import type { Got } from "@crossy/protocol";
import { beforeAll, describe, expect, it } from "vitest";
import { maskOf } from "./grids";
import { planJobs, PLANNED } from "./jobs";
import { testBoard } from "./testBoard";
import type { Board, Job } from "./work";

/** Entries joined to one another through squares they share, the biggest such group. */
function biggestKnot(board: Board, is: (id: string) => boolean): string[] {
  const by = new Map(board.entries.map((e) => [e.id, e]));
  let best: string[] = [];
  for (const { id } of board.entries) {
    if (!is(id)) continue;
    const knot = [id];
    for (const at of knot)
      for (const other of by.get(at)!.crosses)
        if (is(other) && !knot.includes(other)) knot.push(other);
    if (knot.length > best.length) best = knot;
  }
  return best;
}

describe("the job of every entry", () => {
  let board: Board;
  beforeAll(async () => {
    board = await testBoard(["AGEE"]);
  });
  const jobsAt = (level: (typeof SLOP_LEVELS)[number], seed = 1) =>
    planJobs(board, 9, level, seed);

  for (const level of SLOP_LEVELS)
    it(`${level}: a board whose clues all do their jobs is ${level}, by levelFaults itself`, () => {
      for (const seed of [1, 2, 3]) {
        const jobs = jobsAt(level, seed);
        const got = new Map<string, Got>(
          board.entries.map((e) => [e.id, PLANNED[jobs[e.id]!]]),
        );
        const names = new Set(
          board.entries.filter((e) => e.fewKnow).map((e) => e.id),
        );
        expect(
          levelFaults({ mask: maskOf(board.rows), got, names }, 9)[level],
        ).toEqual([]);
      }
    });

  it("hard: four or more tough clues hold one another's letters, and none is a name", () => {
    const jobs = jobsAt("hard");
    const knot = biggestKnot(board, (id) => jobs[id] === "TOUGH");
    expect(knot.length).toBeGreaterThanOrEqual(4);
    for (const id of knot)
      expect(board.entries.find((e) => e.id === id)!.name).toBe(false);
  });
  it("easy and medium: no tough clue, and no two stretches cross", () => {
    for (const level of ["easy", "medium"] as const) {
      const jobs = jobsAt(level);
      const far = (job: Job | undefined) => job === "STRETCH" || job === "JOKE";
      expect(Object.values(jobs)).not.toContain("TOUGH");
      expect(
        biggestKnot(board, (id) => far(jobs[id])).length,
      ).toBeLessThanOrEqual(1);
    }
  });
  it("a name few would know is always a way in", () => {
    const agee = board.entries.find((e) => e.letters === "AGEE")!.id;
    for (const level of SLOP_LEVELS) expect(jobsAt(level)[agee]).toBe("WAY IN");
  });
  it("the same seed gives the same jobs", () => {
    expect(jobsAt("hard", 5)).toEqual(jobsAt("hard", 5));
  });
});
