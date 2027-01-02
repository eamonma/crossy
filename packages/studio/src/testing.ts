// A document from a drawing, and the reader for vectors/studio. For tests only: nothing in
// index.ts exports it.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import {
  fromFill,
  toFill,
  type Square,
  type StudioDocument,
} from "@crossy/protocol/studio";
import type { PuzzleView } from "./derive";
import { SCHEMA_VERSION } from "./migrate";

/** A document as vectors/studio/README.md writes one. */
export interface Drawn {
  readonly grid: readonly string[];
  /** Fields over the drawn squares; `fill` here can be a rebus. */
  readonly squares?: Readonly<Record<string, object>>;
  readonly rules?: Partial<StudioDocument["rules"]>;
  readonly answers?: StudioDocument["answers"];
  readonly meta?: Partial<StudioDocument["meta"]>;
  readonly autofill?: Partial<StudioDocument["autofill"]>;
  readonly look?: StudioDocument["look"];
  readonly kept?: StudioDocument["kept"];
  readonly notes?: string;
}

export function draw(drawn: Drawn): StudioDocument {
  const drawnSquares = [...drawn.grid.join("")].map((c): Square => {
    if (c === "#") return { kind: "block" };
    if (c === "_") return { kind: "void" };
    return c === "." ? { kind: "open" } : { kind: "open", fill: toFill(c) };
  });
  return {
    schemaVersion: SCHEMA_VERSION,
    type: "crossword",
    rules: {
      preset: "custom",
      symmetry: "none",
      minEntryLength: 2,
      uncheckedAllowed: true,
      connected: false,
      maxWordCount: null,
      enumerations: false,
      ...drawn.rules,
    },
    grid: {
      rows: drawn.grid.length,
      cols: drawn.grid[0]?.length ?? 0,
      squares: drawnSquares.map((square, i) => ({
        ...square,
        ...drawn.squares?.[String(i)],
      })),
    },
    answers: drawn.answers ?? {},
    meta: { title: "", byline: "", ...drawn.meta },
    autofill: {
      wordLists: [],
      minScore: 50,
      excluded: [],
      runs: {},
      ...drawn.autofill,
    },
    ...(drawn.look !== undefined && { look: drawn.look }),
    ...(drawn.kept !== undefined && { kept: drawn.kept }),
    ...(drawn.notes !== undefined && { notes: drawn.notes }),
  };
}

/** The grid as `draw` reads it. A rebus shows its first letter. */
export function drawing(document: StudioDocument): string[] {
  const { rows, cols, squares } = document.grid;
  const all = squares
    .map((square) => {
      if (square.kind === "block") return "#";
      if (square.kind === "void") return "_";
      return square.fill === undefined ? "." : fromFill(square.fill).charAt(0);
    })
    .join("");
  return Array.from({ length: rows }, (_, r) =>
    all.slice(r * cols, (r + 1) * cols),
  );
}

/** What a case says of the document it ends with. Left out: nothing is said of it. */
export interface Outcome {
  readonly grid?: readonly string[];
  readonly squares?: Readonly<Record<string, object>>;
  readonly answers?: StudioDocument["answers"];
  readonly meta?: object;
  readonly rules?: object;
  readonly autofill?: object;
  readonly notes?: null;
  /** Null: the puzzle is a plain one. */
  readonly look?: StudioDocument["look"] | null;
}

export function expectOutcome(document: StudioDocument, then: Outcome): void {
  if (then.grid) expect(drawing(document)).toEqual(then.grid);
  for (const [i, square] of Object.entries(then.squares ?? {}))
    expect(document.grid.squares[Number(i)], `square ${i}`).toEqual(square);
  if (then.answers) expect(document.answers).toEqual(then.answers);
  if (then.meta) expect(document.meta).toEqual(then.meta);
  if (then.rules) expect(document.rules).toMatchObject(then.rules);
  for (const [key, value] of Object.entries(then.autofill ?? {}))
    expect(document.autofill).toHaveProperty(key, value);
  if (then.look !== undefined) expect(document.look ?? null).toEqual(then.look);
  if (then.notes === null) expect(document).not.toHaveProperty("notes");
}

/** A change to a document before it is checked, since most broken ones cannot be drawn. */
export interface Edit {
  readonly at: readonly (string | number)[];
  /** Absent: take the value out. */
  readonly value?: unknown;
}
export function edited(document: unknown, edits: readonly Edit[]): unknown {
  const copy = structuredClone(document);
  for (const { at, value } of edits) {
    const path = [...at];
    const key = path.pop()!;
    const owner = path.reduce<unknown>(
      (part, step) => (part as Record<string | number, unknown>)[step],
      copy,
    ) as Record<string | number, unknown>;
    if (value !== undefined) owner[key] = value;
    else if (Array.isArray(owner)) owner.splice(Number(key), 1);
    else delete owner[key];
  }
  return copy;
}

const here = dirname(fileURLToPath(import.meta.url));

export function readVectors<T extends { name: string }>(file: string): T[] {
  const cases = JSON.parse(
    readFileSync(resolve(here, "../../../vectors/studio", file), "utf8"),
  ) as T[];
  expect(cases.length).toBeGreaterThan(0);
  expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
  return cases;
}

/** A view as plain JSON: a set is a list, a map an object, and partners are asked of every square. */
export function plainView(view: PuzzleView): unknown {
  const { partnersOf, structure, ...slices } = view.slices;
  const plain = (value: unknown): unknown => {
    if (value instanceof Map) return Object.fromEntries(value);
    if (value instanceof Set) return [...value];
    return value;
  };
  return {
    ...view,
    slices: {
      ...Object.fromEntries(
        Object.entries(slices).map(([key, value]) => [key, plain(value)]),
      ),
      numbers: plain(structure.numbers),
      partners: Array.from(
        { length: slices.shape.rows * slices.shape.cols },
        (_, i) => partnersOf(i),
      ),
    },
  };
}

/** The assertion rule: an expected object constrains the fields it lists, a list is exact. */
export function expectMatch(
  actual: unknown,
  expected: unknown,
  path = "",
): void {
  if (Array.isArray(expected)) {
    expect(Array.isArray(actual), `${path} is a list`).toBe(true);
    const list = actual as unknown[];
    expect(list.length, `${path} length`).toBe(expected.length);
    expected.forEach((e, i) => expectMatch(list[i], e, `${path}[${i}]`));
  } else if (expected !== null && typeof expected === "object") {
    expect(actual, path).toBeTypeOf("object");
    for (const [key, value] of Object.entries(expected))
      expectMatch(
        (actual as Record<string, unknown> | null)?.[key],
        value,
        `${path}.${key}`,
      );
  } else expect(actual, path).toBe(expected);
}
