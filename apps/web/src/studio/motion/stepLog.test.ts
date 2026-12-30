import { describe, expect, it } from "vitest";
import { recordedRun } from "./recorded/runs.test-util";
import { StepLog } from "./stepLog";

const read = (name: Parameters<typeof recordedRun>[0]) => {
  const log = new StepLog();
  log.read({ chunks: recordedRun(name).chunks.map(({ chunk }) => chunk) });
  return log;
};

describe("the steps of a run, as a list", () => {
  it("lists every step of a short run, one sentence each", () => {
    const { head, left, tail } = read("small").lines(100);
    expect(left).toBe(0);
    expect(tail).toEqual([]);
    expect(head[0]).toMatch(/ is next, with /);
    expect(head.at(-1)).toBe("Every entry is filled.");
    expect(head.every((line) => /\.$/.test(line))).toBe(true);
  });

  it("lists the start and the end of a long one, and says how many are not there", () => {
    const { head, left, tail } = read("twentyOne").lines(40);
    expect(head).toHaveLength(20);
    expect(tail).toHaveLength(20);
    expect(left).toBeGreaterThan(100);
    expect(tail.at(-1)).toBe("Every entry is filled.");
  });

  it("begins with the theme entries when it made a grid", () => {
    const { head, tail } = read("buildFifteen").lines(1000);
    expect(head[0]).toBe("The theme entries go in.");
    expect(tail).toEqual([]);
    expect(head).toContain("This way works. The theme entries stay here.");
    expect(head.at(-1)).toBe("Every entry is filled.");
  });

  it("says nothing of theme entries when it placed none", () => {
    const log = new StepLog();
    log.read({
      chunks: [
        {
          open: { size: 3, themeEntries: [], pattern: ["CAT", "...", "..."] },
          records: Int32Array.from([1, 5, 6, 1, -1, -1, 1, 4, 1, 0, 8, 5, 8]),
        },
      ],
    });
    const { head } = log.lines(100);
    expect(head).toContain("This grid pattern works.");
    expect(head.join(" ")).not.toContain("theme entries");
  });

  it("goes on from where it had read to", () => {
    const all = recordedRun("twentyOne").chunks.map(({ chunk }) => chunk);
    const log = new StepLog();
    log.read({ chunks: all.slice(0, 2) });
    const before = log.count;
    log.read({ chunks: all });
    expect(log.count).toBeGreaterThan(before);
    expect(log.lines(40)).toEqual(read("twentyOne").lines(40));
  });
});
