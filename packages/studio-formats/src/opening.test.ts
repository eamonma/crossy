// Opening a file in the Studio. What the Studio wrote comes back the same, what it does not understand goes out
// as it came in, and whatever somebody opens, the document is a sound one or there is none.
import { readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { StudioDocument } from "@crossy/protocol/studio";
import { fromFill } from "@crossy/protocol/studio";
import {
  apply,
  derive,
  lettersOf,
  publishProblems,
  shownClue,
  validate,
} from "@crossy/studio";
import { exportNews, openFile, writeFile } from "./index";
import type { Opened } from "./index";
import { madeUpPuzzle } from "./madeUp.test-util";

const RUNS = { numRuns: 300 };
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const ids = () => {
  let n = 0;
  return () => `id${n++}`;
};
function open(bytes: Uint8Array): Opened {
  const read = openFile(bytes, ids());
  if (!read.ok) throw new Error(read.code);
  return read;
}
const openIpuz = (fields: object): Opened => open(utf8(JSON.stringify(fields)));
const written = (document: StudioDocument): Record<string, unknown> =>
  JSON.parse(new TextDecoder().decode(writeFile(document, "ipuz"))) as Record<
    string,
    unknown
  >;
const hasLetters = ({ grid }: StudioDocument): boolean =>
  grid.squares.some((one) => one.kind === "open" && one.fill !== undefined);

/** What a solver would see of a puzzle, and who made it. */
function seen(document: StudioDocument) {
  const view = derive(document);
  const { grid, meta, rules, answers, look } = document;
  // Whose the names are is the maker's own business.
  const lines = { ...meta };
  delete lines.bylineFrom;
  delete lines.copyrightFrom;
  return {
    grid: {
      ...grid,
      squares: grid.squares.map((square) => {
        if (square.kind !== "open") return { kind: square.kind };
        const { suggested, run, locked, ...open } = square;
        void [suggested, run, locked];
        return open;
      }),
    },
    meta: lines,
    enumerations: rules.enumerations,
    clues: view.entries.map(({ letters, clue }) => {
      // An entry that is not filled shows no clue, whatever its letters will be.
      if (letters === null) return null;
      const record = answers[letters];
      const shown = record && shownClue(record);
      return {
        text: (clue?.text ?? "").replace(/\s+/g, " ").trim(),
        styled: shown?.parts.some((part) => "t" in part && part.s) ?? false,
        answer: record?.answer,
        enumeration: record?.enumeration,
        explanation: record?.explanation,
      };
    }),
    look: look && {
      ...look,
      things: look.things.map(({ id, drawn }) => ({ id, drawn })),
    },
  };
}

describe("what the Studio wrote", () => {
  it("comes back from an ipuz file as a solver would see it, and nothing is said to be lost", () => {
    fc.assert(
      fc.property(madeUpPuzzle({ bars: true }).filter(hasLetters), (made) => {
        const { document, lost, homeless } = open(writeFile(made, "ipuz"));
        expect(validate(document)).toEqual([]);
        expect(seen(document)).toEqual(seen(made));
        expect([...lost]).toEqual([]);
        expect(homeless).toEqual([]);
        expect(document.kept).toBeUndefined();
      }),
      RUNS,
    );
  });

  it("comes back whole from Crossy's own file", () => {
    fc.assert(
      fc.property(madeUpPuzzle({ bars: true }), (made) => {
        const { document } = open(writeFile(made, "crossy"));
        const { bylineFrom, copyrightFrom, ...meta } = document.meta;
        expect({ ...document, meta }).toEqual(made);
        expect(bylineFrom).toBe(made.meta.byline === "" ? undefined : "file");
        expect(copyrightFrom).toBe(made.meta.copyright && "file");
      }),
      RUNS,
    );
  });

  it("comes back from a .puz file but for what was said to be lost", () => {
    fc.assert(
      fc.property(madeUpPuzzle({ bars: false }).filter(hasLetters), (made) => {
        const { document, lost } = open(writeFile(made, "puz"));
        expect(validate(document)).toEqual([]);
        expect([...lost]).toEqual([]);
        if (exportNews(made).lostInPuz!.size > 0) return;
        expect(seen(document).grid).toEqual(seen(made).grid);
      }),
      RUNS,
    );
  });
});

/** A small puzzle with more in it than the Studio understands. */
const RICH = {
  version: "http://ipuz.org/v2",
  kind: ["http://ipuz.org/crossword/crypticcrossword#1"],
  title: "Small Hours",
  author: "Ada Vale",
  copyright: "© 2026 Ada Vale",
  publisher: "The Synthetic Times",
  difficulty: "<b>Hard</b>",
  uniqueid: "abc-1",
  saved: [
    ["C", 0],
    [0, "#"],
  ],
  annotation: "<script>alert(1)</script>",
  dimensions: { width: 2, height: 2 },
  puzzle: [
    [{ cell: 1, style: { mark: { TR: "x" }, color: "FFD78B" } }, 0],
    [0, "#"],
  ],
  solution: [
    ["C", "HOT/COLD"],
    ["A", "#"],
  ],
  clues: {
    "Across:Horizontal": [
      { number: 1, clue: "See 1-Down", image: "https://example.com/a.png" },
    ],
    Down: [{ number: 1, clue: "Two", references: [{ number: 1 }] }],
  },
  volatile: {
    "com.example": "",
    "com.example:cursor": "puzzle",
    "com.example:timer": "*",
  },
  "com.example:prefs": { dark: true },
  "com.example:cursor": [1, 1],
  "com.example:timer": 12,
  "org.other:x": null,
};

describe("what another program wrote", () => {
  it("is kept where the Studio has no use for it, with nothing said to be lost, and written back as it was", () => {
    const { document, lost } = openIpuz(RICH);
    expect(validate(document)).toEqual([]);
    expect([...lost]).toEqual([]);
    const back = written(document);
    for (const field of [
      "kind",
      "difficulty",
      "uniqueid",
      "saved",
      "annotation",
      "publisher",
      "com.example:prefs",
      "com.example:cursor",
      "com.example:timer",
    ] as const)
      expect(back[field], field).toEqual(RICH[field]);
    expect(back["volatile"]).toEqual({
      "com.example:prefs": "",
      "com.example:cursor": "puzzle",
      "com.example:timer": "*",
    });
    expect(back["puzzle"]).toEqual(RICH.puzzle);
    expect(back["solution"]).toEqual(RICH.solution);
    expect(back["clues"]).toEqual(RICH.clues);
    // And it does so again.
    expect(written(open(writeFile(document, "ipuz")).document)).toEqual(back);
  });

  it("a part that went with something is not written back once that has changed, as the format asks", () => {
    const { document } = openIpuz(RICH);
    const retitled = written(
      apply(document, { type: "setMeta", meta: { title: "Late" } }),
    );
    expect(retitled).not.toHaveProperty("com.example:timer");
    expect(retitled).not.toHaveProperty("uniqueid");
    expect(retitled).toHaveProperty("com.example:cursor");
    expect(retitled).toHaveProperty("saved");

    const redrawn = written(
      apply(document, { type: "setCircle", squares: [0], on: true }),
    );
    expect(redrawn).not.toHaveProperty("com.example:cursor");
    expect(redrawn).not.toHaveProperty("saved");
    expect(redrawn).toHaveProperty("com.example:prefs");
    expect(redrawn["difficulty"]).toBe(RICH.difficulty);
    // The mark is in the square yet, and so is what the maker has put there.
    expect(redrawn["puzzle"]).toMatchObject([
      [{ style: { mark: { TR: "x" }, shapebg: "circle" } }, 0],
      [0, "#"],
    ]);
  });

  it("a square keeps its other answers as long as it has the first, and a mark as long as it is open", () => {
    const { document } = openIpuz(RICH);
    const retyped = written(
      apply(document, { type: "fill", squares: [1], values: ["A"] }),
    );
    expect(retyped["solution"]).toEqual([
      ["C", "A"],
      ["A", "#"],
    ]);
    const blocked = written(
      apply(document, { type: "addBlock", squares: [0], alone: true }),
    );
    expect(JSON.stringify(blocked)).not.toContain('"TR"');
  });

  it("is told of when it goes out as a .puz file, which has no place for it", () => {
    const { lostInPuz } = exportNews(openIpuz(RICH).document);
    expect([...lostInPuz!.keys()]).toEqual([
      "shades",
      "marks",
      "pictures",
      "publisher",
      "difficulty",
    ]);
  });

  it("is within the document's limit, and what there is no room for is told by name", () => {
    const { document, lost } = openIpuz({
      ...RICH,
      difficulty: "x".repeat(150_000),
      explanation: "y".repeat(100_000),
      clues: {
        Across: [
          { number: 1, clue: "One", image: `data:${"z".repeat(100_000)}` },
        ],
        Down: [[1, "Two"]],
      },
    });
    expect(validate(document)).toEqual([]);
    expect([...lost]).toEqual([
      ["pictures", 1],
      ["afterword", 1],
    ]);
  });

  it("a field may have any name, one that every object has among them", () => {
    const names = { constructor: "a", toString: ["b"], hasOwnProperty: {} };
    const { document } = openIpuz({ ...RICH, ...names });
    expect(written(document)).toMatchObject({
      constructor: "a",
      toString: ["b"],
    });
    const big = openIpuz({ ...RICH, constructor: "x".repeat(300_000) });
    expect([...big.lost]).toEqual([["others", 1]]);
  });

  it("a clue that is a picture and no words has nothing to hold the picture, and that is told", () => {
    const { lost } = openIpuz({
      ...RICH,
      clues: {
        Across: [{ number: 1, image: "a.png" }],
        Down: [[1, "Two"]],
      },
    });
    expect([...lost]).toEqual([["pictures", 1]]);
  });

  it("however deep a part goes, it is not followed", () => {
    const deep = `${"[".repeat(1_000)}${"]".repeat(1_000)}`;
    const text = JSON.stringify({ ...RICH, difficulty: "DEEP" }).replace(
      '"DEEP"',
      deep,
    );
    const { document, lost } = open(utf8(text));
    expect(validate(document)).toEqual([]);
    expect([...lost]).toEqual([["difficulty", 1]]);
  });
});

const plain = (over: object = {}) => ({
  version: "http://ipuz.org/v2",
  kind: ["http://ipuz.org/crossword#1"],
  title: "Pets",
  author: "Ada Vale",
  dimensions: { width: 3, height: 1 },
  puzzle: [[1, 0, 0]],
  solution: [["C", "A", "T"]],
  clues: { Across: [[1, "Pet"]], Down: [] },
  ...over,
});

describe("what a file becomes", () => {
  it("its letters and its clues are the maker's, and its clues are final", () => {
    const { document } = openIpuz(plain());
    expect(document.answers).toEqual({
      CAT: {
        clues: [
          {
            id: "id0",
            parts: [{ t: "Pet" }],
            source: "import",
            accepted: true,
          },
        ],
        final: "id0",
      },
    });
    for (const square of document.grid.squares)
      expect(square).not.toHaveProperty("suggested");
  });

  it("its byline and copyright line stay, and nobody can publish under them until the maker answers", () => {
    const { document } = openIpuz(plain({ copyright: "© Ada Vale" }));
    expect(document.meta).toMatchObject({
      byline: "Ada Vale",
      bylineFrom: "file",
      copyright: "© Ada Vale",
      copyrightFrom: "file",
    });
    expect(publishProblems(document).errors).toEqual([
      {
        code: "NAME_FROM_FILE",
        data: { byline: "Ada Vale", copyright: "© Ada Vale" },
      },
    ]);
    expect(
      publishProblems(apply(document, { type: "ownNames" })).errors,
    ).toEqual([]);
  });

  it("a clue of an entry with an empty square has no answer to be kept under, and is handed back", () => {
    const { document, homeless, lost } = openIpuz(
      plain({
        solution: [["C", 0, "T"]],
        clues: {
          Across: [{ number: 1, clue: "<i>Pet</i>", enumeration: "3" }],
        },
      }),
    );
    expect(homeless).toEqual([{ number: 1, dir: "across", text: "Pet (3)" }]);
    expect(document.answers).toEqual({});
    expect([...lost]).toEqual([]);
  });

  it("a number in a clue follows its entry, as one typed in the Studio does", () => {
    const { document } = openIpuz(
      plain({
        dimensions: { width: 2, height: 2 },
        puzzle: [
          [1, 0],
          [0, "#"],
        ],
        solution: [
          ["C", "A"],
          ["T", "#"],
        ],
        clues: { Across: [[1, "See 1-Down"]], Down: [[1, "Two"]] },
      }),
    );
    expect(document.answers["CA"]!.clues[0]!.parts).toEqual([
      { t: "See " },
      { ref: { dir: "down", row: 0, col: 0 }, was: "CT", short: true },
      { t: "-Down" },
    ]);
  });

  it("an answer in the grid twice has one clue in the Studio, and that is said", () => {
    const { document, lost } = openIpuz(
      plain({
        dimensions: { width: 2, height: 2 },
        puzzle: [
          [1, 2],
          [3, 0],
        ],
        solution: [
          ["A", "B"],
          ["B", "B"],
        ],
        clues: {
          Across: [
            [1, "One"],
            [3, "Same"],
          ],
          Down: [
            [1, "Another"],
            [2, "Same"],
          ],
        },
      }),
    );
    expect(document.answers["AB"]!.clues).toHaveLength(2);
    expect(document.answers["BB"]!.clues).toHaveLength(1);
    expect([...lost]).toEqual([["repeats", 1]]);
  });

  it("its rules are read off its grid", () => {
    const grid = (rows: readonly string[], over: object = {}) => {
      const cells = rows.map((row) => [...row]);
      return openIpuz({
        ...plain(),
        dimensions: { width: rows[0]!.length, height: rows.length },
        puzzle: cells.map((row) => row.map((c) => (c === "#" ? "#" : 0))),
        solution: cells,
        clues: { Across: [], Down: [] },
        ...over,
      });
    };
    // A file whose clues are not one for each entry is refused, so these grids have none.
    const dots = (black: string) => [`A#${black[0]}`, "###", `${black[1]}#A`];
    expect(grid(dots("AA")).document.rules).toMatchObject({
      symmetry: "quarterTurn",
      preset: "mini",
    });
    expect(grid(dots("A#")).document.rules.symmetry).toBe("antiDiagonal");
  });
});

describe("a file nobody should trust", () => {
  const vectors = (name: string) =>
    JSON.parse(
      readFileSync(
        new URL(`../../../vectors/puzzle-files/${name}`, import.meta.url),
        "utf8",
      ),
    ) as { name: string; file?: string; text?: string; document?: unknown }[];
  const all = [
    ...vectors("puz.json").map(({ name, file }) => ({
      name: `puz: ${name}`,
      bytes: new Uint8Array(Buffer.from(file!, "base64")),
    })),
    ...vectors("ipuz.json").map(({ name, text, document }) => ({
      name: `ipuz: ${name}`,
      bytes: utf8(text ?? JSON.stringify(document)),
    })),
  ];

  it("each vector is a sound document or is refused by name", () => {
    for (const { name, bytes } of all) {
      const read = openFile(bytes, ids());
      if (read.ok) expect(validate(read.document), name).toEqual([]);
      else expect(read.code, name).toMatch(/^[A-Z_]+$/);
    }
  });

  it("changed anywhere, it is a sound document or is refused, and nothing throws", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...all),
        fc.array(fc.tuple(fc.nat(), fc.integer({ min: 0, max: 255 })), {
          minLength: 1,
          maxLength: 4,
        }),
        ({ bytes }, changes) => {
          const copy = bytes.slice();
          for (const [at, byte] of changes) copy[at % copy.length] = byte;
          const read = openFile(copy, ids());
          if (read.ok) expect(validate(read.document)).toEqual([]);
        },
      ),
      { numRuns: 5_000 },
    );
  });

  it.each([
    ['{"file":"crossy-studio-1","document":{}}', "FILE_DAMAGED"],
    ['{"file":"crossy-studio-1","docu', "FILE_DAMAGED"],
    ['{"file":"crossy-studio-2"}', "FROM_NEWER_CROSSY"],
    [
      '{"file":"crossy-studio-1","document":{"schemaVersion":99}}',
      "FROM_NEWER_CROSSY",
    ],
    ["%PDF-1.7", "VALIDATION"],
    ["", "VALIDATION"],
  ])("%j is %s", (text, code) => {
    expect(openFile(utf8(text), ids())).toMatchObject({ ok: false, code });
  });

  it("no letter is another than the file's", () => {
    const { bytes } = all.find(({ name }) => /rebus square/.test(name))!;
    const { document } = open(bytes);
    for (const square of document.grid.squares)
      if (square.kind === "open" && square.fill !== undefined)
        expect(lettersOf(fromFill(square.fill))).toBe(fromFill(square.fill));
  });
});
