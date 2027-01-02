import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fromFill } from "@crossy/protocol/studio";
import type { StudioDocument } from "@crossy/protocol/studio";
import {
  fromAnswer,
  parseClueRuns,
  readIpuz,
  readPuz,
} from "@crossy/puzzle-files";
import type { FileRead, PuzzleFile, Room } from "@crossy/puzzle-files";
import { derive, shownClue } from "@crossy/studio";
import { draw } from "@crossy/studio/testing";
import { exportNews, fileName, writeFile } from "./index";
import { madeUpPuzzle, PRIVATE } from "./madeUp.test-util";

const RUNS = { numRuns: 300 };
const ANY: Room = {
  maxSide: 50,
  bars: true,
  emptySquares: true,
  refuses: () => null,
};
const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
const fileOf = (read: FileRead): PuzzleFile => {
  if (!read.ok) throw new Error(`${read.code}: ${read.message}`);
  return read.file;
};
/** A file with no letter at all is one no reader takes. */
const hasLetters = (document: StudioDocument): boolean =>
  document.grid.squares.some(
    (one) => one.kind === "open" && one.fill !== undefined,
  );
const letters = (file: PuzzleFile) =>
  file.squares.map((one) =>
    one.kind === "open" ? one.answers.map(fromAnswer).join() : one.kind,
  );

describe("a file for other people", () => {
  it("has the maker's letters and the clues the Studio shows, in each kind", () => {
    fc.assert(
      fc.property(madeUpPuzzle({ bars: false }).filter(hasLetters), (made) => {
        const { entries } = derive(made);
        const puz = fileOf(readPuz(writeFile(made, "puz"), ANY));
        const ipuz = fileOf(readIpuz(text(writeFile(made, "ipuz")), ANY));
        const drawn = made.grid.squares.map((one) =>
          one.kind === "open"
            ? one.fill === undefined
              ? ""
              : fromFill(one.fill)
            : one.kind,
        );
        expect(letters(ipuz)).toEqual(drawn);
        expect(letters(puz)).toEqual(
          drawn.map((one) => (one === "void" ? "block" : one)),
        );
        expect(
          [...ipuz.across, ...ipuz.down].map(
            ({ clue }) => parseClueRuns(clue).text,
          ),
        ).toEqual(
          entries.map(({ clue }) =>
            (clue?.text ?? "").replace(/\s+/g, " ").trim(),
          ),
        );
      }),
      RUNS,
    );
  });

  it("never has what is the maker's alone, and the news says there is some (INV-S12)", () => {
    fc.assert(
      fc.property(madeUpPuzzle({ bars: false }), (made) => {
        for (const kind of ["puz", "ipuz"] as const)
          expect(text(writeFile(made, kind))).not.toContain(PRIVATE);
        const { notes, clues } = exportNews(made).yours;
        const records = Object.values(made.answers);
        expect(notes).toBe(
          made.notes !== undefined ||
            records.some(({ note }) => note !== undefined),
        );
        expect(clues).toBe(
          records.flatMap((record) =>
            record.clues.filter((clue) =>
              clue.parts.some((part) => "t" in part && part.t === PRIVATE),
            ),
          ).length,
        );
      }),
      RUNS,
    );
  });

  it("says what the grid still lacks", () => {
    const made = draw({
      grid: ["AB", "C."],
      answers: {
        AB: {
          clues: [
            { id: "c1", parts: [{ t: "x" }], source: "maker", accepted: true },
          ],
        },
      },
    });
    expect(exportNews(made).unfinished).toEqual({ squares: 1, clues: 3 });
  });
});

describe("Crossy's own file", () => {
  it("has the whole document, private words and all", () => {
    fc.assert(
      fc.property(madeUpPuzzle({ bars: true }), (made) => {
        expect(JSON.parse(text(writeFile(made, "crossy")))).toMatchObject({
          document: JSON.parse(JSON.stringify(made)) as object,
        });
      }),
      RUNS,
    );
  });
});

describe("what a .puz file would be without", () => {
  it("is nothing for a plain puzzle", () => {
    const { lostInPuz } = exportNews(draw({ grid: ["AB", "C#"] }));
    expect(lostInPuz?.size).toBe(0);
  });

  it("is counted, in the order it is told", () => {
    const made = draw({
      grid: ["AB", "C_"],
      squares: { "0": { shade: "gray" }, "1": { shade: "#ffd78b" } },
      answers: {
        AB: {
          explanation: "Because",
          clues: [
            {
              id: "c1",
              parts: [{ t: "Not " }, { t: "off", s: ["i"] }],
              source: "maker",
              accepted: true,
            },
          ],
        },
      },
      meta: { editor: "Bo Lee", date: "2026-12-30" },
      look: {
        things: [{ id: "t1", drawn: "river" }],
        boards: [{ id: "solving" }, { id: "solved" }],
      },
    });
    expect([...exportNews(made).lostInPuz!]).toEqual([
      ["look", 1],
      ["shades", 2],
      ["gaps", 1],
      ["styles", 1],
      ["explanations", 1],
      ["editor", 1],
      ["date", 1],
    ]);
  });

  it("is the puzzle itself where entries end at bars, so there is no .puz", () => {
    const made = draw({
      grid: ["AB", "CD"],
      squares: { "0": { barRight: true } },
    });
    expect(exportNews(made).lostInPuz).toBeNull();
  });
});

describe("the name of a file", () => {
  it.each([
    ["Paper Round", "Paper Round.puz"],
    ["", "crossword.puz"],
    ["../etc: a/b", "etc a b.puz"],
    ["字".repeat(200), `${"字".repeat(80)}.puz`],
  ])("%j is %j", (title, name) => {
    expect(fileName(title, "puz")).toBe(name);
  });
});

it("shows a clue that is not final, as the Studio does", () => {
  const made = draw({
    grid: ["AB"],
    answers: {
      AB: {
        clues: [
          {
            id: "c1",
            parts: [{ t: "x" }],
            source: "dictionary",
            accepted: false,
          },
        ],
      },
    },
  });
  expect(shownClue(made.answers["AB"]!)?.id).toBe("c1");
  const { across } = fileOf(readIpuz(text(writeFile(made, "ipuz")), ANY));
  expect(across[0]!.clue).toBe("x");
});
