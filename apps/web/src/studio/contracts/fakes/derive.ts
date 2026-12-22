// A plain `derive`, correct and slow: everything is worked out from scratch, then each part that
// came out equal to the last one keeps its identity.
import type { Clue, StudioDocument } from "../document";
import type {
  Entry,
  EntryView,
  GridSlices,
  Pattern,
  PuzzleView,
  Structure,
} from "../views";
import { fromFill } from "./fill";

function patternOf(document: StudioDocument): Pattern {
  const { rows, cols, squares } = document.grid;
  const blocks = new Set<number>();
  const voids = new Set<number>();
  const bars = new Map<number, 1 | 2 | 3>();
  squares.forEach((square, i) => {
    if (square.kind === "block") blocks.add(i);
    else if (square.kind === "void") voids.add(i);
    else {
      const edge = (square.barRight ? 1 : 0) + (square.barBelow ? 2 : 0);
      if (edge !== 0) bars.set(i, edge as 1 | 2 | 3);
    }
  });
  return {
    rows,
    cols,
    blocks,
    ...(voids.size > 0 && { voids }),
    ...(bars.size > 0 && { bars }),
  };
}

function structureOf(pattern: Pattern): Structure {
  const { rows, cols } = pattern;
  const closed = new Set([...pattern.blocks, ...(pattern.voids ?? [])]);
  const runs = (i: number, direction: Entry["direction"]): boolean => {
    // Does an entry run from square i into the next one this way?
    const last =
      direction === "across" ? i % cols === cols - 1 : i >= (rows - 1) * cols;
    const next = direction === "across" ? i + 1 : i + cols;
    const bar = pattern.bars?.get(i) ?? 0;
    return (
      !last &&
      !closed.has(i) &&
      !closed.has(next) &&
      (bar & (direction === "across" ? 1 : 2)) === 0
    );
  };
  const numbers = new Map<number, number>();
  const found = { across: [] as Entry[], down: [] as Entry[] };
  const through = {
    across: new Map<number, Entry>(),
    down: new Map<number, Entry>(),
  };
  for (let i = 0; i < rows * cols; i++) {
    for (const direction of ["across", "down"] as const) {
      const step = direction === "across" ? 1 : cols;
      const before = direction === "across" ? i % cols > 0 : i >= cols;
      if (!runs(i, direction) || (before && runs(i - step, direction)))
        continue;
      const squares = [i];
      for (let at = i; runs(at, direction); at += step) squares.push(at + step);
      if (!numbers.has(i)) numbers.set(i, numbers.size + 1);
      const entry = { number: numbers.get(i)!, direction, squares };
      found[direction].push(entry);
      for (const square of squares) through[direction].set(square, entry);
    }
  }
  return {
    numbers,
    ...found,
    entryAt: (square, direction) => through[direction].get(square),
  };
}

/** Where a black square at `square` would also go, without itself. */
function partners(document: StudioDocument, square: number): number[] {
  const { rows, cols } = document.grid;
  const [r, c] = [Math.floor(square / cols), square % cols];
  const at = (row: number, col: number): number => row * cols + col;
  const half = at(rows - 1 - r, cols - 1 - c);
  const isSquare = rows === cols;
  const all = {
    none: [],
    rotational: [half],
    quarterTurn: isSquare
      ? [at(c, rows - 1 - r), half, at(cols - 1 - c, r)]
      : [half],
    leftRight: [at(r, cols - 1 - c)],
    upDown: [at(rows - 1 - r, c)],
    diagonal: isSquare ? [at(c, r)] : [],
    antiDiagonal: isSquare ? [at(cols - 1 - c, rows - 1 - r)] : [],
  }[document.rules.symmetry];
  return [...new Set(all)].filter((i) => i !== square);
}

const textOf = (clue: Clue): string =>
  clue.parts.map((p) => ("t" in p ? p.t : (p.was ?? ""))).join("");

/** `next`, or `last` when the two hold the same things. */
function keep<T>(last: T | undefined, next: T, key: (value: T) => string): T {
  return last !== undefined && key(last) === key(next) ? last : next;
}
const setKey = (s: ReadonlySet<number>): string => [...s].join();
const mapKey = (m: ReadonlyMap<number, unknown>): string =>
  JSON.stringify([...m]);

export function derive(
  document: StudioDocument,
  previous?: PuzzleView,
): PuzzleView {
  const last = previous?.slices;
  const { rows, cols, squares } = document.grid;
  const pattern = keep(
    last?.pattern,
    patternOf(document),
    (p) =>
      `${p.rows}x${p.cols}:${setKey(p.blocks)}:${setKey(p.voids ?? new Set())}:${mapKey(p.bars ?? new Map())}`,
  );
  const structure =
    pattern === last?.pattern ? last.structure : structureOf(pattern);
  const letters = new Map<number, string>();
  const marked = {
    suggested: new Set<number>(),
    given: new Set<number>(),
    circled: new Set<number>(),
    shaded: new Set<number>(),
    locked: new Set<number>(),
  };
  squares.forEach((square, i) => {
    if (square.kind !== "open") return;
    if (square.fill !== undefined) letters.set(i, fromFill(square.fill));
    if (square.suggested) marked.suggested.add(i);
    if (square.given) marked.given.add(i);
    if (square.circle) marked.circled.add(i);
    if (square.shade !== undefined) marked.shaded.add(i);
    if (square.locked) marked.locked.add(i);
  });

  const all = [...structure.across, ...structure.down];
  const indexOf = new Map(all.map((entry, i) => [entry, i]));
  const spelled = new Set<string>();
  const themeSquares = new Set<number>();
  const notes = new Set<number>();
  const entries = all.map((entry): EntryView => {
    const first = entry.squares[0]!;
    const place = {
      dir: entry.direction,
      row: Math.floor(first / cols),
      col: first % cols,
    };
    const values = entry.squares.map((i) => letters.get(i));
    const full = values.includes(undefined) ? null : values.join("");
    const record = full === null ? undefined : document.answers[full];
    if (full !== null) spelled.add(full);
    if (record?.themeEntry)
      for (const square of entry.squares) themeSquares.add(square);
    if (record?.note !== undefined) notes.add(first);
    const clue =
      record?.clues.find((c) => c.id === record.final) ??
      record?.clues.find((c) => c.accepted) ??
      record?.clues[0];
    const across = entry.direction === "across" ? "down" : "across";
    return {
      ...place,
      number: entry.number,
      squares: entry.squares,
      letters: full,
      pattern: values.map((v) => v ?? "?").join(""),
      crossings: entry.squares.flatMap((square) => {
        const other = structure.entryAt(square, across);
        return other === undefined ? [] : [indexOf.get(other)!];
      }),
      locked: entry.squares.every((i) => marked.locked.has(i)),
      themeEntry: record?.themeEntry === true,
      revealer: record?.revealer === true,
      clue:
        clue === undefined || clue.parts.length === 0
          ? null
          : {
              text: textOf(clue),
              state: clue.id === record?.final ? "final" : "draft",
              accepted: clue.accepted,
            },
      offers:
        record !== undefined
          ? []
          : Object.keys(document.answers).filter((key) => {
              const { lastEntry, clues } = document.answers[key]!;
              return (
                clues.length > 0 &&
                lastEntry?.dir === place.dir &&
                lastEntry.row === place.row &&
                lastEntry.col === place.col
              );
            }),
    };
  });

  const lockedEntries = all.filter((_, i) => entries[i]!.locked);
  const inLocked = new Set(lockedEntries.flatMap((e) => e.squares));
  const loneLocks = new Set(
    [...marked.locked].filter((square) => !inLocked.has(square)),
  );
  const open = squares.length - pattern.blocks.size;
  const slices: GridSlices = {
    shape: keep(last?.shape, { rows, cols }, (s) => `${s.rows}x${s.cols}`),
    pattern,
    structure,
    letters: keep(last?.letters, letters, mapKey),
    suggested: keep(last?.suggested, marked.suggested, setKey),
    given: keep(last?.given, marked.given, setKey),
    circled: keep(last?.circled, marked.circled, setKey),
    shaded: keep(last?.shaded, marked.shaded, setKey),
    notes: keep(last?.notes, notes, setKey),
    lockedEntries: keep(last?.lockedEntries, lockedEntries, (list) =>
      list.map((e) => `${e.direction}${e.squares.join()}`).join("|"),
    ),
    loneLocks: keep(last?.loneLocks, loneLocks, setKey),
    themeSquares: keep(last?.themeSquares, themeSquares, setKey),
    partnersOf: (square) => partners(document, square),
  };
  return {
    slices,
    entries: keep(previous?.entries, entries, JSON.stringify),
    numbers: keep(
      previous?.numbers,
      {
        wordCount: entries.length,
        blackSquares: pattern.blocks.size,
        openSquares: open - (pattern.voids?.size ?? 0),
        filledSquares: letters.size,
        filledEntries: entries.filter((e) => e.letters !== null).length,
        cluedEntries: entries.filter((e) => e.clue !== null).length,
        suggestedSquares: marked.suggested.size,
        uncheckedSquares: squares.filter(
          (square, i) =>
            square.kind === "open" &&
            (structure.entryAt(i, "across") === undefined) !==
              (structure.entryAt(i, "down") === undefined),
        ).length,
      },
      JSON.stringify,
    ),
    notInGrid: keep(
      previous?.notInGrid,
      Object.keys(document.answers).filter((key) => !spelled.has(key)),
      JSON.stringify,
    ),
  };
}
