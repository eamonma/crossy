// Made-up puzzle files of every shape, for the laws (laws.test.ts). Not exported.
import fc from "fast-check";
import { parseClueRuns, writeClueRuns } from "./clueRuns";
import { toAnswer } from "./file";
import type { FileEntry, FileSquare, PuzzleFile } from "./file";
import { entriesOf } from "./grid";

/** Few of them, so that they meet: what means something in HTML, in JSON and in old encodings. */
const CHARS = [...'ab Zé“”’—&<>;:"\\/’字🐈\u00a0'];
/** What reads as markup, and what does not. */
const MARKUP = ["&amp;", "<i>", "<br>"];

const orNull = <T>(arbitrary: fc.Arbitrary<T>): fc.Arbitrary<T | null> =>
  fc.option(arbitrary, { nil: null });
/** Text with single spaces and none at its ends, as every reader gives. */
function wordsFrom(chars: readonly string[]) {
  const loose = fc
    .array(fc.constantFrom(...chars), { maxLength: 12 })
    .map((all) => all.join(""));
  const line = loose.map((text) => text.replace(/\s+/g, " ").trim());
  const note = fc.array(line, { minLength: 1, maxLength: 5 }).map((lines) =>
    lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  );
  const isSaid = (text: string): boolean => text !== "";
  return {
    loose,
    line: line.filter(isSaid),
    note: orNull(note.filter(isSaid)),
  };
}
/** A clue in the one form that the run laws make. */
const clueOf = (loose: fc.Arbitrary<string>) =>
  fc
    .array(
      fc.record({
        t: loose,
        s: fc.subarray(["b", "i", "sub", "sup"] as const),
      }),
      { maxLength: 4 },
    )
    .map((runs) => parseClueRuns(writeClueRuns(runs)))
    .map(({ text, runs }) => writeClueRuns(runs ?? [{ t: text }]));

const letters = fc.oneof(
  { weight: 8, arbitrary: fc.constantFrom(..."ABCDEZ") },
  { weight: 1, arbitrary: fc.constantFrom("0", "7") },
  { weight: 2, arbitrary: fc.constantFrom("HEART", "AB", "ST4R") },
);
const flag = fc.option(fc.constant(true as const), { nil: undefined });
const square = fc.oneof(
  { weight: 2, arbitrary: fc.constant({ kind: "block" } as const) },
  { weight: 1, arbitrary: fc.constant({ kind: "void" } as const) },
  {
    weight: 9,
    arbitrary: fc.record({
      kind: fc.constant("open" as const),
      letters: fc.option(letters, { nil: undefined, freq: 8 }),
      circle: flag,
      shade: fc.option(fc.constantFrom("highlight", "FFD78B", "0A0B0C"), {
        nil: undefined,
        freq: 2,
      }),
      given: flag,
      barRight: flag,
      barBelow: flag,
    }),
  },
);

/** The fields that are there, and no others. */
const only = <T extends object>(fields: T) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as { [K in keyof T]?: NonNullable<T[K]> };

/** `markup`: whether its words may have in them what a reader takes for markup. */
export function madeUpFile({
  markup,
}: {
  readonly markup: boolean;
}): fc.Arbitrary<PuzzleFile> {
  const { loose, line, note } = wordsFrom(
    markup ? [...CHARS, ...MARKUP] : CHARS.filter((c) => !/[&<]/.test(c)),
  );
  const named = orNull(line);
  return (
    fc
      .record({
        rows: fc.integer({ min: 1, max: 7 }),
        cols: fc.integer({ min: 1, max: 7 }),
        all: fc.array(square, { minLength: 49, maxLength: 49 }),
        /** Most grids have none. */
        bars: fc.constantFrom(false, false, true),
        said: fc.array(
          fc.record({
            clue: clueOf(loose),
            enumeration: fc.option(fc.constantFrom("3,5", "2-4", "7"), {
              nil: undefined,
            }),
            answer: fc.option(fc.constantFrom("ice cream", "AC/DC & <co>"), {
              nil: undefined,
            }),
            explanation: fc.option(line, { nil: undefined }),
          }),
          { minLength: 98, maxLength: 98 },
        ),
        showsEnumerations: fc.boolean(),
        title: named,
        author: named,
        copyright: named,
        note,
        publisher: named,
        editor: named,
        date: orNull(fc.constantFrom("2026-02-28", "1976-12-05")),
        look: fc.boolean(),
        /** Opened from an ipuz file with more in it than is understood. */
        more: fc.boolean(),
      })
      .map(
        ({ rows, cols, all, bars, said, look, more, ...rest }): PuzzleFile => {
          const drawn = all.slice(0, rows * cols);
          const isOpen = (i: number): boolean => drawn[i]?.kind === "open";
          const squares = drawn.map((one, i): FileSquare => {
            if (one.kind !== "open") return one;
            const {
              letters: answer,
              given,
              barRight,
              barBelow,
              ...marks
            } = one;
            return {
              ...only(marks),
              kind: "open",
              answers:
                answer === undefined
                  ? []
                  : [answer, ...(more && i % 5 === 0 ? ["Q"] : [])].map(
                      toAnswer,
                    ),
              ...only({
                given: answer === undefined ? undefined : given,
                // A bar has an open square on both sides.
                barRight:
                  bars && i % cols < cols - 1 && isOpen(i + 1)
                    ? barRight
                    : undefined,
                barBelow: bars && isOpen(i + cols) ? barBelow : undefined,
              }),
            };
          });
          const { across, down } = entriesOf(rows, cols, squares);
          const entry = (
            { number, squares }: (typeof across)[number],
            i: number,
          ): FileEntry => {
            const { clue, enumeration, answer, explanation } = said[i]!;
            return {
              number,
              squares,
              clue,
              ...(more &&
                i % 4 === 0 && { kept: { image: "a.png", tags: [1] } }),
              ...only({
                enumeration,
                answer: answer === undefined ? undefined : toAnswer(answer),
                explanation:
                  explanation === undefined ? undefined : toAnswer(explanation),
              }),
            };
          };
          return {
            rows,
            cols,
            squares,
            across: across.map(entry),
            down: down.map((one, i) => entry(one, across.length + i)),
            ...rest,
            beyond: new Set(),
            ...(more && {
              kept: {
                fields: {
                  kind: ["http://ipuz.org/crossword/crypticcrossword#1"],
                  difficulty: "<b>Hard</b>",
                  zones: [{ rect: [1, 1, 1, 1] }],
                },
                squares: new Map(
                  squares.flatMap((one, i) =>
                    one.kind !== "void" && i % 3 === 0
                      ? [
                          [
                            i,
                            {
                              cell: { style: { mark: { TR: "x" } }, hint: [i] },
                              solution: { style: { color: 3 } },
                            },
                          ],
                        ]
                      : [],
                  ),
                ),
                headings: { down: "Vertical" },
              },
            }),
            ...(look && {
              extensions: {
                "com.example:look": {
                  value: { things: ["river", 1, null] },
                  goesWith: "puzzle",
                },
              },
            }),
          };
        },
      )
      // A file with no letter in it is refused, and so is one with an X in every square.
      .filter(({ squares }) =>
        squares.some((one) => one.kind === "open" && one.answers.length > 0),
      )
  );
}
