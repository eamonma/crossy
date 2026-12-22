// A document from a drawing, and the reader for vectors/studio. For tests only: nothing in
// index.ts exports it.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import {
  fromFill,
  toFill,
  type OpenSquare,
  type Square,
  type StudioDocument,
} from "@crossy/protocol/studio";
import type { PuzzleView } from "./derive";

/** A document as vectors/studio/README.md writes one. */
export interface Drawn {
  readonly grid: readonly string[];
  /** Fields over the drawn squares; `fill` here can be a rebus. */
  readonly squares?: Readonly<Record<string, object>>;
  readonly rules?: Partial<StudioDocument["rules"]>;
  readonly answers?: StudioDocument["answers"];
  readonly meta?: Partial<StudioDocument["meta"]>;
  readonly autofill?: Partial<StudioDocument["autofill"]>;
  readonly notes?: string;
}

export function draw(drawn: Drawn): StudioDocument {
  const drawnSquares = [...drawn.grid.join("")].map((c): Square => {
    if (c === "#") return { kind: "block" };
    if (c === "_") return { kind: "void" };
    return c === "." ? { kind: "open" } : { kind: "open", fill: toFill(c) };
  });
  return {
    schemaVersion: 1,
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

/** An open square of a document, for a test that knows it is one. */
export function openSquare(document: StudioDocument, i: number): OpenSquare {
  const square = document.grid.squares[i];
  if (square?.kind !== "open") throw new Error(`square ${i} is not open`);
  return square;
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
