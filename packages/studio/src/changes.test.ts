// What the laws do not say about changes and steps.
import { describe, expect, it } from "vitest";
import {
  apply,
  diff,
  HISTORY_LIMIT,
  JOIN_WITHIN_MS,
  NO_HISTORY,
  patch,
  readHistory,
  record,
} from "./index";
import type { Change } from "./index";
import { draw } from "./testing";

const TEN = draw({
  grid: ["TEN", "O#O", "NET"],
  answers: { TEN: { clues: [], themeEntry: true } },
});

describe("diff and patch", () => {
  it("hold the value on each side as canonical JSON, and leave out a side that has none", () => {
    const after = apply(TEN, { type: "setCircle", squares: [0], on: true });
    expect(diff(TEN, after)).toEqual([
      { path: "sq/0/0/circle", after: "true" },
    ]);
  });

  it("INV-S7: hold a suggested black square as one value, whose it is with it", () => {
    const suggested = { type: "suggest", squares: [], values: [] } as const;
    const empty = draw({ grid: ["A.B"] });
    const gray = apply(empty, { ...suggested, blocks: [1] });
    const own = apply(gray, { type: "accept", squares: [1] });
    const [open, whole] = ['"open"', '{"kind":"block","suggested":true}'];
    const at = "sq/0/1/kind";
    expect(diff(empty, gray)).toEqual([change(at, open, whole)]);
    expect(diff(gray, own)).toEqual([change(at, whole, '"block"')]);
    expect(patch(empty, diff(empty, gray))).toEqual(gray);
    expect(patch(own, diff(gray, own), true)).toEqual(gray);
  });

  it("INV-S5: share every part no change names", () => {
    const changes = diff(
      TEN,
      apply(TEN, { type: "fill", squares: [0], values: ["B"] }),
    );
    const after = patch(TEN, changes);
    expect(after.answers).toBe(TEN.answers);
    expect(after.meta).toBe(TEN.meta);
    expect(after.grid.squares.map((s, i) => s === TEN.grid.squares[i])).toEqual(
      [false, ...Array<boolean>(8).fill(true)],
    );
  });
});

const change = (path: string, before: string, after: string): Change => ({
  path,
  before,
  after,
});

describe("the undo history", () => {
  it("joins steps with one key until a pause", () => {
    const step = (at: number, from: string, to: string) => ({
      at,
      join: "title",
      changes: [change("meta/title", from, to)],
    });
    let history = record(NO_HISTORY, step(0, '""', '"D"'));
    history = record(history, step(JOIN_WITHIN_MS, '"D"', '"De"'));
    expect(history.undo).toHaveLength(1);
    expect(history.undo[0]!.changes).toEqual([
      change("meta/title", '""', '"De"'),
    ]);
    history = record(history, step(2 * JOIN_WITHIN_MS + 1, '"De"', '"Deu"'));
    expect(history.undo).toHaveLength(2);
  });

  it("drops a joined step that ends where it began", () => {
    const step = (from: string, to: string) => ({
      at: 0,
      join: "title",
      changes: [change("meta/title", from, to)],
    });
    const history = record(record(NO_HISTORY, step("1", "2")), step("2", "1"));
    expect(history).toEqual(NO_HISTORY);
  });

  it("lets the oldest steps go past the limit, and never the last", () => {
    const big = "x".repeat(HISTORY_LIMIT / 2);
    let history = NO_HISTORY;
    for (let at = 0; at < 3; at++)
      history = record(history, { at, changes: [change("notes", "", big)] });
    expect(history.undo.map(({ at }) => at)).toEqual([2]);
    history = record(history, {
      at: 3,
      changes: [change("notes", big, big + big)],
    });
    expect(history.undo.map(({ at }) => at)).toEqual([3]);
  });

  it("reads anything that is not a history as none", () => {
    for (const stored of [null, 7, { undo: 1 }, { undo: [{}], redo: [] }])
      expect(readHistory(stored)).toBe(NO_HISTORY);
  });
});
