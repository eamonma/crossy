// Which clues are marked for the reader, and with whose faces (design/solve/ASKING.md A11 to A15).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeServerMessage } from "@crossy/protocol";
import { fixturePuzzle } from "../flare/fixture";
import { askBy } from "./fixture";
import {
  askMarks,
  clueFilled,
  latestVisit,
  notVisited,
  putAsk,
  readOver,
} from "./marks";

const puzzle = fixturePuzzle();
const names = (marks: ReturnType<typeof askMarks>, key: string) =>
  marks.get(key)?.map((a) => a.by.userId);

describe("A11, A12 the marks", () => {
  it("A12: one clue holds everybody who asked about it, the latest first", () => {
    const marks = askMarks(
      [
        askBy("greg", 4, "across", "2026-12-27T20:00:00.000Z"),
        askBy("ana", 4, "across", "2026-12-27T20:05:00.000Z"),
        askBy("greg", 2, "down"),
      ],
      puzzle,
      new Set(),
    );
    expect(names(marks, "across-4")).toEqual(["ana", "greg"]);
    expect(names(marks, "down-2")).toEqual(["greg"]);
  });

  it("A12: somebody asking the same again moves to the front and adds nothing", () => {
    const asks = putAsk(
      [
        askBy("ana", 4, "across", "2026-12-27T20:05:00.000Z"),
        askBy("greg", 4, "across", "2026-12-27T20:00:00.000Z"),
      ],
      askBy("greg", 4, "across", "2026-12-27T20:09:00.000Z"),
    );
    expect(asks).toHaveLength(2);
    expect(names(askMarks(asks, puzzle, new Set()), "across-4")).toEqual([
      "greg",
      "ana",
    ]);
  });

  it("A13: the mark goes when every square holds a value, and comes back when one is cleared", () => {
    const asks = [askBy("greg", 4, "across")];
    const cells = puzzle.acrossClues.find((c) => c.number === 4)!.cells;
    expect(askMarks(asks, puzzle, new Set(cells.slice(1))).size).toBe(1);
    expect(askMarks(asks, puzzle, new Set(cells)).size).toBe(0);
    expect(askMarks(asks, puzzle, new Set(cells.slice(0, 2))).size).toBe(1);
  });

  it("A13: asked about while it was filled in, the mark stays whatever becomes of the squares", () => {
    const filled = new Set(
      puzzle.acrossClues.find((c) => c.number === 4)!.cells,
    );
    const was = askBy("ana", 4, "across", "2026-12-27T20:05:00.000Z", true);
    const wasNot = askBy("greg", 4, "across");
    expect(names(askMarks([was, wasNot], puzzle, filled), "across-4")).toEqual([
      "ana",
    ]);
    expect(
      names(askMarks([was, wasNot], puzzle, new Set()), "across-4"),
    ).toEqual(["ana", "greg"]);
  });

  it("A13: having been on a clue ends what was asked while it was filled in, up to the latest the app had", () => {
    const early = askBy("ana", 4, "across", "2026-12-27T20:05:00.000Z", true);
    const open = askBy("greg", 4, "across", "2026-12-27T20:06:00.000Z");
    const other = askBy("ana", 2, "down", "2026-12-27T20:01:00.000Z", true);
    const asks = [open, early, other];
    const visit = latestVisit(asks, { number: 4, direction: "across" });
    expect(visit).toBe("2026-12-27T20:06:00.000Z");
    expect(latestVisit([open], { number: 4, direction: "across" })).toBeNull();
    const visits = new Map([["across-4", visit!]]);
    expect(notVisited(asks, visits)).toEqual([open, other]);
    // One that came as they left still waits.
    const late = askBy("mara", 4, "across", "2026-12-27T20:07:00.000Z", true);
    expect(notVisited([late, early], visits)).toEqual([late]);
  });

  it("A15: an ask whose clue the puzzle does not have shows nothing", () => {
    expect(askMarks([askBy("greg", 36, "down")], puzzle, new Set()).size).toBe(
      0,
    );
  });

  it("A15: a read replaces what was held, and keeps a notice that came while it was read", () => {
    const heard = askBy("ana", 1, "down", "2026-12-27T20:09:00.000Z");
    const read = [askBy("greg", 4, "across")];
    expect(readOver(read, [heard]).map((a) => a.by.userId)).toEqual([
      "ana",
      "greg",
    ]);
    expect(readOver([heard, ...read], [heard])).toHaveLength(2);
  });
});

const vectors = (file: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../vectors/asks/${file}`, import.meta.url),
      "utf-8",
    ),
  );

describe("vectors/asks as the web reads them", () => {
  const { cases } = vectors("filled.json") as {
    cases: {
      name: string;
      given: { cells: number[]; board: Record<string, { v: string | null }> };
      then: { filled: boolean };
    }[];
  };
  it.each(cases.map((c) => [c.name, c] as const))(
    "filled.json: %s",
    (_, { given, then }) => {
      const filled = new Set(
        Object.entries(given.board).flatMap(([cell, at]) =>
          at.v === null || at.v === undefined ? [] : [Number(cell)],
        ),
      );
      expect(clueFilled(given, filled)).toBe(then.filled);
    },
  );

  const frames = vectors("receive.json") as {
    name: string;
    frame: unknown;
    then: { notice?: unknown; malformed?: unknown };
  }[];
  it.each(frames.map((c) => [c.name, c] as const))(
    "receive.json: %s",
    (_, { frame, then }) => {
      const got = decodeServerMessage(frame);
      if (then.notice === undefined) expect(got.ok).toBe(false);
      else expect(got).toEqual({ ok: true, value: then.notice });
    },
  );
});
