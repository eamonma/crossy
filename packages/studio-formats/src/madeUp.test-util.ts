// Made-up puzzles of every shape a maker can leave one in, for the laws. Not exported.
import fc from "fast-check";
import { toFill } from "@crossy/protocol/studio";
import type {
  AnswerRecord,
  Clue,
  CluePart,
  Look,
  Place,
  Square,
  StudioDocument,
} from "@crossy/protocol/studio";
import {
  createDocument,
  derive,
  isBlank,
  normalParts,
  validate,
} from "@crossy/studio";

const flag = fc.option(fc.constant(true as const), { nil: undefined });
const maybe = <T>(arbitrary: fc.Arbitrary<T>) =>
  fc.option(arbitrary, { nil: undefined });
/** The fields that are there, and no others. */
const only = <T extends object>(fields: T) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as { [K in keyof T]?: NonNullable<T[K]> };

/** Two letters, so answers meet and repeat; a rebus; and a zero, which is an empty square to some. */
const fill = fc.constantFrom("A", "A", "B", "B", "HEART", "0");
const square = fc.oneof(
  { weight: 3, arbitrary: fc.constant<Square>({ kind: "block" }) },
  {
    weight: 1,
    arbitrary: fc.constant<Square>({ kind: "block", suggested: true }),
  },
  { weight: 1, arbitrary: fc.constant<Square>({ kind: "void" }) },
  {
    weight: 14,
    arbitrary: fc
      .record({
        fill: fc.option(fill, { nil: undefined, freq: 10 }),
        standing: fc.constantFrom("", "", "suggested", "locked", "given"),
        circle: flag,
        shade: maybe(fc.constantFrom("gray", "#ffd78b", "#0a0b0c")),
        barRight: flag,
        barBelow: flag,
      })
      .map(({ fill, standing, ...marks }) => ({
        kind: "open" as const,
        ...only(marks),
        ...(fill !== undefined && {
          fill: toFill(fill),
          ...(standing !== "" && { [standing]: true }),
        }),
      })),
  },
);

const words = fc.constantFrom(
  "See",
  "“Hi” & <bye>",
  "&amp;",
  "naïve 字",
  "1 down, 2 to go",
  "A  b",
);
/** Every private word in a made-up puzzle has this in it. */
export const PRIVATE = "PRIVATE";

const style = fc.subarray(["b", "i", "sub", "sup"] as const);
const clueParts = (places: readonly Place[]): fc.Arbitrary<CluePart[]> =>
  fc.array(
    fc.oneof(
      {
        weight: 3,
        arbitrary: fc
          .record({ t: words, s: style })
          .map(({ t, s }): CluePart => (s.length > 0 ? { t, s } : { t })),
      },
      ...(places.length > 0
        ? [
            {
              weight: 1,
              arbitrary: fc
                .constantFrom(...places)
                .map((ref): CluePart => ({ ref, short: true })),
            },
          ]
        : []),
    ),
    { maxLength: 3 },
  );

const line = fc.constantFrom("", "", "Ada Vale", "R&D <3 “x”");
const LOOK: Look = {
  things: [{ id: "t1", drawn: "river", name: PRIVATE }],
  boards: [{ id: "solving" }, { id: "solved", own: { "t1/strength": 0.5 } }],
};

/** `bars`: whether its grid may have any. */
export const madeUpPuzzle = ({
  bars,
}: {
  readonly bars: boolean;
}): fc.Arbitrary<StudioDocument> =>
  fc
    .record({
      rows: fc.integer({ min: 2, max: 6 }),
      cols: fc.integer({ min: 2, max: 6 }),
      all: fc.array(square, { minLength: 36, maxLength: 36 }),
      enumerations: fc.boolean(),
      title: line,
      byline: line,
      editor: line,
      copyright: line,
      blurb: fc.constantFrom("", "Two\n\nparts & <more>", "One"),
      date: fc.constantFrom("", "2026-12-30"),
      notes: fc.constantFrom(undefined, PRIVATE),
      look: fc.boolean(),
    })
    .map(({ rows, cols, all, enumerations, look, notes, ...meta }) => {
      const drawn = all.slice(0, rows * cols);
      const isOpen = (i: number): boolean => drawn[i]?.kind === "open";
      const squares = drawn.map((one, i): Square => {
        if (one.kind !== "open") return one;
        const { barRight, barBelow, ...rest } = one;
        return {
          ...rest,
          ...(bars &&
            barRight &&
            i % cols < cols - 1 &&
            isOpen(i + 1) && { barRight }),
          ...(bars && barBelow && isOpen(i + cols) && { barBelow }),
        };
      });
      const blank = createDocument({ rows, cols, preset: "custom" });
      const { title, byline, ...optional } = meta;
      return {
        ...blank,
        rules: { ...blank.rules, enumerations },
        grid: { rows, cols, squares },
        meta: {
          title,
          byline,
          ...Object.fromEntries(
            Object.entries(optional).filter(([, value]) => value !== ""),
          ),
        },
        ...(look && { look: LOOK }),
        ...(notes !== undefined && { notes }),
      };
    })
    .chain((document) => {
      const { entries } = derive(document);
      const places = entries.map(({ dir, row, col }): Place => ({
        dir,
        row,
        col,
      }));
      const inGrid = [
        ...new Set(entries.flatMap(({ letters }) => letters ?? [])),
      ];
      // One answer waits for a place in the grid, so nobody else sees what is written about it.
      const keys = [...inGrid, "WAITING"];
      const record = (letters: string, k: number) =>
        fc
          .record({
            shown: clueParts(places),
            spare: fc.boolean(),
            final: fc.boolean(),
            answer: fc.boolean(),
            enumeration: maybe(fc.constantFrom("3,2", "1-4")),
            explanation: maybe(fc.constantFrom("Because & <so>", "Two\nlines")),
            note: maybe(fc.constant(PRIVATE)),
            themeEntry: flag,
          })
          .map(({ shown, spare, final, answer, ...rest }): AnswerRecord => {
            const waits = letters === "WAITING";
            const clue = (id: string, parts: CluePart[]): Clue => ({
              id,
              parts: normalParts(parts),
              source: "maker",
              accepted: true,
            });
            const first = clue(`c${k}`, waits ? [{ t: PRIVATE }] : shown);
            const clues = isBlank(first) ? [] : [first];
            if (spare) clues.push(clue(`s${k}`, [{ t: PRIVATE }]));
            const isShown = clues[0] === first;
            return {
              ...only({
                ...rest,
                explanation: waits ? undefined : rest.explanation,
                // As people write it: with a space after the first letter.
                answer: answer
                  ? `${letters.slice(0, 1).toLowerCase()} ${letters.slice(1)}`
                  : undefined,
                final: final && isShown ? first.id : undefined,
              }),
              // With nothing to show, a spare clue would be the one that shows.
              clues: isShown || waits ? clues : [],
            };
          });
      return fc.tuple(...keys.map(record)).map((records): StudioDocument => ({
        ...document,
        answers: Object.fromEntries(
          keys.flatMap((letters, i) =>
            Object.entries(records[i]!).some(
              ([key, value]) => key !== "clues" || (value as []).length > 0,
            )
              ? [[letters, records[i]!]]
              : [],
          ),
        ),
      }));
    })
    .filter((document) => {
      const broken = validate(document);
      if (broken.length > 0) throw new Error(JSON.stringify(broken));
      return true;
    });
