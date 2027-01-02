// What a format can carry comes back the same, over made-up puzzles of every shape. What it cannot is said.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseClueRuns, writeClueRuns } from "./clueRuns";
import type { FileEntry, FileSquare, PuzzleFile, Room } from "./file";
import { madeUpFile } from "./madeUp.test-util";
import { readCopyright } from "./prose";
import { readIpuz } from "./readIpuz";
import { readPuz } from "./readPuz";
import { writeIpuz } from "./writeIpuz";
import { fitsPuz, lostInPuz, writePuz } from "./writePuz";

const RUNS = { numRuns: 500 };
const ANY: Room = {
  maxSide: 50,
  bars: true,
  emptySquares: true,
  refuses: () => null,
};
const back = (read: ReturnType<typeof readPuz>): PuzzleFile => {
  if (!read.ok) throw new Error(`${read.code}: ${read.message}`);
  return read.file;
};
/** A copy with some of its fields left out. */
const without = <T extends object, K extends keyof T>(
  from: T,
  ...keys: K[]
): Omit<T, K> =>
  Object.fromEntries(
    Object.entries(from).filter(([key]) => !keys.includes(key as K)),
  ) as Omit<T, K>;
/** A copyright line is written as it is, so what looks like markup in one is read as markup. */
const copyrightOf = ({ copyright }: PuzzleFile): string | null =>
  copyright === null ? null : readCopyright(copyright).text;

describe("ipuz", () => {
  it("gives back everything a file holds, and all it was opened with", () => {
    fc.assert(
      fc.property(madeUpFile({ markup: true }), (file) => {
        // What is beyond the type is worked out from what is kept, so it is not compared.
        expect(without(back(readIpuz(writeIpuz(file), ANY)), "beyond")).toEqual(
          { ...without(file, "beyond"), copyright: copyrightOf(file) },
        );
      }),
      RUNS,
    );
  });

  it("never lets what was kept of a file take the place of what the puzzle says now", () => {
    fc.assert(
      fc.property(madeUpFile({ markup: true }), (file) => {
        const plain = without(file, "kept", "extensions");
        const mean: PuzzleFile = {
          ...plain,
          kept: {
            fields: {
              puzzle: "#",
              solution: "#",
              empty: "A",
              volatile: {},
              "com.example:x": 1,
            },
            squares: new Map(
              file.squares.map((_, i) => [
                i,
                { cell: { cell: "#" }, solution: { value: "Z" } },
              ]),
            ),
            headings: {},
          },
        };
        expect(without(back(readIpuz(writeIpuz(mean), ANY)), "beyond")).toEqual(
          without(back(readIpuz(writeIpuz(plain), ANY)), "beyond"),
        );
      }),
      RUNS,
    );
  });

  it("names our own fields in a domain, with what they were made from", () => {
    fc.assert(
      fc.property(madeUpFile({ markup: true }), (file) => {
        const written = JSON.parse(writeIpuz(file)) as Record<string, unknown>;
        const own = Object.keys(file.extensions ?? {});
        expect(Object.keys(written).filter((key) => key.includes(":"))).toEqual(
          own,
        );
        expect(Object.keys(written["volatile"] ?? {})).toEqual(own);
      }),
      RUNS,
    );
  });
});

describe(".puz", () => {
  const plain = (markup: string): string => parseClueRuns(markup).text;
  /** What is left of a file once it has been a .puz. */
  const inPuz = (file: PuzzleFile): PuzzleFile => {
    const square = (one: FileSquare): FileSquare => {
      if (one.kind !== "open") return { kind: "block" };
      return { ...without(one, "shade"), answers: one.answers.slice(0, 1) };
    };
    const entry = ({
      number,
      squares,
      clue,
      enumeration,
    }: FileEntry): FileEntry => ({
      number,
      squares,
      clue:
        file.showsEnumerations && enumeration !== undefined
          ? `${plain(clue)} (${enumeration})`.trim()
          : plain(clue),
    });
    return {
      rows: file.rows,
      cols: file.cols,
      squares: file.squares.map(square),
      across: file.across.map(entry),
      down: file.down.map(entry),
      showsEnumerations: false,
      title: file.title,
      author: file.author,
      copyright: file.copyright,
      note: file.note,
      publisher: null,
      editor: null,
      date: null,
      beyond: new Set(),
    };
  };
  // A .puz has plain words, which every program but Crossy shows as they stand. Crossy reads markup in them,
  // so these have none.
  const files = madeUpFile({ markup: false }).filter(fitsPuz);

  it("gives back all but what is said to be lost", () => {
    fc.assert(
      fc.property(files, (file) => {
        expect(back(readPuz(writePuz(file), ANY))).toEqual(inPuz(file));
      }),
      RUNS,
    );
  });

  it("loses nothing where it says nothing is lost", () => {
    fc.assert(
      fc.property(files, (file) => {
        const entry = ({ number, squares, clue }: FileEntry): FileEntry => ({
          number,
          squares,
          clue: plain(clue),
        });
        const simple: PuzzleFile = {
          ...without(file, "extensions", "kept"),
          squares: inPuz(file).squares,
          across: file.across.map(entry),
          down: file.down.map(entry),
          showsEnumerations: false,
          publisher: null,
          editor: null,
          date: null,
        };
        expect(lostInPuz(simple).size).toBe(0);
        expect(back(readPuz(writePuz(simple), ANY))).toEqual(simple);
      }),
      RUNS,
    );
  });

  it("is of the older version, which every program reads, whenever Latin-1 holds its words", () => {
    fc.assert(
      fc.property(files, (file) => {
        const bytes = writePuz(file);
        const words = JSON.stringify([
          file.title,
          file.author,
          file.copyright,
          file.note,
          [...file.across, ...file.down].map(({ clue }) => plain(clue)),
        ]);
        expect(bytes[0x18]).toBe(
          /[^\x20-\x7e\xa0-\xff]/.test(words) ? 0x32 : 0x31,
        );
      }),
      RUNS,
    );
  });
});

describe("the markup of a clue", () => {
  const runs = fc.array(
    fc.record({
      t: fc.fullUnicodeString({ maxLength: 6 }),
      s: fc.subarray(["b", "i", "sub", "sup"] as const),
    }),
    { maxLength: 5 },
  );
  it("reads back as the same words in the same styles", () => {
    fc.assert(
      fc.property(runs, (some) => {
        const once = parseClueRuns(writeClueRuns(some));
        expect(once.text).toBe(
          some
            .map(({ t }) => t)
            .join("")
            .replace(/\s+/g, " ")
            .trim(),
        );
        expect(
          parseClueRuns(writeClueRuns(once.runs ?? [{ t: once.text }])),
        ).toEqual(once);
      }),
      RUNS,
    );
  });
});
