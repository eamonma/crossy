// The document's rules, good enough to build screens on until `@crossy/studio` lands: every
// command, no vectors. Nothing outside `contracts` and the tests should import this file but
// `studio/rules.ts`, which picks the rules the app runs on.
import type { Command } from "../commands";
import type {
  AnswerRecord,
  Letters,
  OpenSquare,
  Preset,
  Rules,
  Square,
  StudioDocument,
} from "../document";
import type { Change, DocumentRules, NewPuzzleOptions } from "../rules";
import { SchemaTooNew } from "../rules";
import type { Problem } from "../views";
import { derive } from "./derive";
import { fromFill, lettersOf, toFill } from "./fill";

const american: Rules = {
  preset: "american",
  symmetry: "rotational",
  minEntryLength: 3,
  uncheckedAllowed: false,
  connected: true,
  maxWordCount: 78,
  enumerations: false,
};
const PRESETS: Record<Preset, Rules> = {
  american,
  themeless: { ...american, preset: "themeless", maxWordCount: 72 },
  mini: {
    ...american,
    preset: "mini",
    symmetry: "none",
    minEntryLength: 2,
    maxWordCount: null,
  },
  britishBlocked: {
    ...american,
    preset: "britishBlocked",
    uncheckedAllowed: true,
    maxWordCount: null,
    enumerations: true,
  },
  britishBarred: {
    ...american,
    preset: "britishBarred",
    uncheckedAllowed: true,
    maxWordCount: null,
    enumerations: true,
  },
  custom: { ...american, preset: "custom", maxWordCount: null },
};

function createDocument(options: NewPuzzleOptions): StudioDocument {
  const rules = { ...PRESETS[options.preset] };
  if (options.symmetry !== undefined) rules.symmetry = options.symmetry;
  const empty: StudioDocument = {
    schemaVersion: 1,
    type: "crossword",
    rules,
    grid: {
      rows: options.rows,
      cols: options.cols,
      squares: Array.from({ length: options.rows * options.cols }, () => ({
        kind: "open" as const,
      })),
    },
    answers: {},
    meta: { title: options.title ?? "", byline: options.byline ?? "" },
    autofill: { wordLists: [], minScore: 50, excluded: [], runs: {} },
  };
  return (options.themeEntries ?? []).reduce(
    (document, answer) => apply(document, { type: "addThemeEntry", answer }),
    empty,
  );
}

/** An object without the fields that are undefined or null. */
function without<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined && v !== null),
  ) as T;
}

function omit<T extends object, K extends keyof T>(
  value: T,
  ...keys: K[]
): Omit<T, K> {
  const next = { ...value };
  for (const key of keys) delete next[key];
  return next;
}

function apply(document: StudioDocument, command: Command): StudioDocument {
  const { rows, cols, squares } = document.grid;

  /** Change open squares. A null square is left as it is. */
  const each = (
    indexes: readonly number[],
    change: (square: OpenSquare, n: number) => Square | null,
  ): StudioDocument => {
    const next = [...squares];
    let changed = false;
    indexes.forEach((i, n) => {
      const square = next[i];
      if (square?.kind !== "open") return;
      const to = change(square, n);
      if (to === null) return;
      next[i] = without(to);
      changed = true;
    });
    return changed
      ? { ...document, grid: { rows, cols, squares: next } }
      : document;
  };
  /** A square's letter and its standing change together. */
  const letterOf = (
    square: OpenSquare,
    letter: Partial<
      Pick<OpenSquare, "fill" | "suggested" | "run" | "locked" | "given">
    >,
  ): OpenSquare => {
    const next = { ...square };
    delete next.fill;
    delete next.suggested;
    delete next.run;
    delete next.locked;
    delete next.given;
    return { ...next, ...letter };
  };
  const record = (
    letters: Letters,
    change: (record: AnswerRecord) => AnswerRecord,
  ): StudioDocument => {
    if (letters.length < 2) return document;
    const to = without(change(document.answers[letters] ?? { clues: [] }));
    const answers = { ...document.answers };
    const empty =
      to.clues.length === 0 &&
      Object.keys(to).every((key) => key === "clues" || key === "lastEntry");
    if (empty) delete answers[letters];
    else answers[letters] = to;
    return { ...document, answers };
  };

  switch (command.type) {
    case "fill":
      return each(command.squares, (square, n) => {
        const value = lettersOf(command.values[n] ?? "").slice(0, 10);
        if (value === "" || square.locked) return null;
        if (square.fill === toFill(value) && !square.suggested) return null;
        return letterOf(square, { fill: toFill(value) });
      });
    case "clear":
      return each(command.squares, (square) =>
        square.locked || square.fill === undefined
          ? null
          : letterOf(square, {}),
      );
    case "accept":
      return each(command.squares, (square) =>
        square.suggested
          ? letterOf(square, without({ fill: square.fill! }))
          : null,
      );
    case "lock":
      return each(command.squares, (square) =>
        square.fill === undefined || square.locked
          ? null
          : letterOf(square, { fill: square.fill, locked: true }),
      );
    case "unlock":
      return each(command.squares, (square) =>
        square.locked ? letterOf(square, { fill: square.fill! }) : null,
      );
    case "addBlock":
    case "removeBlock": {
      const adding = command.type === "addBlock";
      const { partnersOf } = derive(document).slices;
      const next = [...squares];
      let changed = false;
      for (const i of command.squares.flatMap((s) => [s, ...partnersOf(s)])) {
        const square = next[i];
        if (square === undefined || square.kind === "void") continue;
        if (adding === (square.kind === "block")) continue;
        if (square.kind === "open" && square.locked) continue;
        next[i] = adding ? { kind: "block" } : { kind: "open" };
        changed = true;
      }
      return changed
        ? { ...document, grid: { rows, cols, squares: next } }
        : document;
    }
    case "setVoid": {
      const next = [...squares];
      for (const i of command.squares)
        if (next[i] !== undefined)
          next[i] = { kind: command.on ? "void" : "open" };
      return { ...document, grid: { rows, cols, squares: next } };
    }
    case "setCircle":
      return each(command.squares, (square) => {
        const { circle, ...rest } = square;
        if ((circle === true) === command.on) return null;
        return command.on ? { ...rest, circle: true } : rest;
      });
    case "setGiven":
      return each(command.squares, (square) => {
        const { given, ...rest } = square;
        if (square.fill === undefined || (given === true) === command.on)
          return null;
        return command.on ? { ...rest, given: true } : rest;
      });
    case "setShade":
      return each(command.squares, (square) => {
        const { shade, ...rest } = square;
        if ((shade ?? null) === command.shade) return null;
        return command.shade === null
          ? rest
          : { ...rest, shade: command.shade };
      });
    case "setBar":
      return each([command.square], (square) => {
        const next = { ...square };
        if ((next[command.side] === true) === command.on) return null;
        if (command.on) next[command.side] = true;
        else delete next[command.side];
        return next;
      });
    case "resize": {
      if (command.rows === rows && command.cols === cols) return document;
      const next: Square[] = [];
      for (let r = 0; r < command.rows; r++)
        for (let c = 0; c < command.cols; c++)
          next.push(
            (r < rows && c < cols ? squares[r * cols + c] : undefined) ?? {
              kind: "open",
            },
          );
      return {
        ...document,
        grid: { rows: command.rows, cols: command.cols, squares: next },
      };
    }
    case "acceptAutofill": {
      const run =
        Math.max(0, ...Object.keys(document.autofill.runs).map(Number)) + 1;
      const filled = each(command.squares, (square, n) => {
        const value = lettersOf(command.values[n] ?? "").slice(0, 10);
        const kept = square.fill !== undefined && !square.suggested;
        return value === "" || square.locked || kept
          ? null
          : letterOf(square, { fill: toFill(value), suggested: true, run });
      });
      if (filled === document) return document;
      const used = new Set(
        filled.grid.squares.map((s) => (s.kind === "open" ? s.run : undefined)),
      );
      const runs = Object.fromEntries(
        Object.entries({
          ...document.autofill.runs,
          [run]: command.run,
        }).filter(([n]) => used.has(Number(n))),
      );
      return { ...filled, autofill: { ...document.autofill, runs } };
    }
    case "addClue":
      return record(command.letters, (r) => ({
        ...r,
        clues: [
          ...r.clues,
          { ...command.clue, accepted: command.clue.source === "maker" },
        ],
        ...(command.at !== undefined && { lastEntry: command.at }),
      }));
    case "editClue":
      return record(command.letters, (r) => ({
        ...r,
        clues: r.clues.map((clue) => {
          if (clue.id !== command.clueId) return clue;
          const next = { ...clue };
          if (command.parts !== undefined) {
            next.parts = [...command.parts];
            if (clue.source !== "maker") next.edited = true;
          }
          if (command.difficulty === null) delete next.difficulty;
          else if (command.difficulty !== undefined)
            next.difficulty = command.difficulty;
          if (command.ignoredWarnings !== undefined)
            next.ignoredWarnings = [...command.ignoredWarnings];
          return next;
        }),
        ...(command.at !== undefined && { lastEntry: command.at }),
      }));
    case "acceptClue":
      return record(command.letters, (r) => ({
        ...r,
        clues: r.clues.map((clue) =>
          clue.id === command.clueId ? { ...clue, accepted: true } : clue,
        ),
      }));
    case "setFinalClue":
      return record(command.letters, (r) => {
        const rest = omit(r, "final");
        const clue = r.clues.find((c) => c.id === command.clueId);
        if (command.clueId !== null && clue?.accepted !== true) return r;
        return clue === undefined ? rest : { ...rest, final: clue.id };
      });
    case "removeClue":
      return record(command.letters, (r) => {
        const { final, ...rest } = r;
        const clues = r.clues.filter((clue) => clue.id !== command.clueId);
        return final === undefined || final === command.clueId
          ? { ...rest, clues }
          : { ...rest, final, clues };
      });
    case "setAnswer":
      return record(command.letters, (r) => {
        const { answer } = command.fields;
        if (answer && lettersOf(answer) !== command.letters) return r;
        return { ...r, ...command.fields } as AnswerRecord;
      });
    case "addThemeEntry": {
      const letters = lettersOf(command.answer);
      return record(letters, (r) => ({
        ...r,
        themeEntry: true,
        ...(command.answer !== letters && { answer: command.answer }),
        ...(command.required !== undefined && { required: command.required }),
      }));
    }
    case "removeThemeEntry":
      return record(command.letters, (r) => {
        return omit(r, "themeEntry", "revealer", "required");
      });
    case "exclude":
    case "allow": {
      const word = lettersOf(command.word);
      const { excluded } = document.autofill;
      if (
        word.length < 2 ||
        excluded.includes(word) === (command.type === "exclude")
      )
        return document;
      const next =
        command.type === "exclude"
          ? [...excluded, word].sort()
          : excluded.filter((w) => w !== word);
      return {
        ...document,
        autofill: { ...document.autofill, excluded: next },
      };
    }
    case "setAutofill":
      return {
        ...document,
        autofill: { ...document.autofill, ...command.settings },
      };
    case "setRule":
      return { ...document, rules: { ...document.rules, ...command.rules } };
    case "setMeta":
      return { ...document, meta: { ...document.meta, ...command.meta } };
    case "setNotes": {
      const rest = omit(document, "notes");
      return command.notes === "" ? rest : { ...rest, notes: command.notes };
    }
  }
}

/** JSON with keys in order, so equal values are equal strings. */
function canon(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canon).join()}]`;
  if (value !== null && typeof value === "object")
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canon(v)}`)
      .join()}}`;
  return JSON.stringify(value);
}

// Coarser addresses than the real `diff`: a square, an answer record, a top-level part.
type Flat = Map<string, unknown>;
function flatten(document: StudioDocument): Flat {
  const { grid, answers, ...rest } = document;
  const flat: Flat = new Map(Object.entries(rest));
  flat.set("grid/rows", grid.rows);
  flat.set("grid/cols", grid.cols);
  grid.squares.forEach((square, i) =>
    flat.set(`sq/${Math.floor(i / grid.cols)}/${i % grid.cols}`, square),
  );
  for (const [key, value] of Object.entries(answers))
    flat.set(`ans/${key}`, value);
  return flat;
}

function diff(before: StudioDocument, after: StudioDocument): Change[] {
  if (before === after) return [];
  const [from, to] = [flatten(before), flatten(after)];
  const changes: Change[] = [];
  for (const path of new Set([...from.keys(), ...to.keys()])) {
    const [a, b] = [from.get(path), to.get(path)];
    if (a === b) continue;
    const [was, is] = [canon(a), canon(b)];
    if (was === is) continue;
    changes.push({
      path,
      ...(a !== undefined && { before: was }),
      ...(b !== undefined && { after: is }),
    });
  }
  return changes;
}

function patch(
  document: StudioDocument,
  changes: readonly Change[],
  back = false,
): StudioDocument {
  const flat = flatten(document);
  for (const change of changes) {
    const [from, to] = back
      ? [change.after, change.before]
      : [change.before, change.after];
    const now = flat.get(change.path);
    if ((now === undefined ? undefined : canon(now)) !== from)
      throw new Error(`the document moved under a change at ${change.path}`);
    if (to === undefined) flat.delete(change.path);
    else flat.set(change.path, JSON.parse(to));
  }
  const top: Record<string, unknown> = {};
  const answers: Record<string, unknown> = {};
  const rows = flat.get("grid/rows") as number;
  const cols = flat.get("grid/cols") as number;
  const squares: Square[] = [];
  for (const [path, value] of flat) {
    const [head, a, b] = path.split("/");
    if (head === "sq") squares[Number(a) * cols + Number(b)] = value as Square;
    else if (head === "ans") answers[a!] = value;
    else if (head !== "grid") top[path] = value;
  }
  return {
    ...top,
    grid: { rows, cols, squares },
    answers,
  } as unknown as StudioDocument;
}

function check(document: StudioDocument): Problem[] {
  const problems: Problem[] = [];
  const { entries } = derive(document);
  const at = (test: (square: OpenSquare) => boolean): number[] =>
    document.grid.squares.flatMap((square, i) =>
      square.kind === "open" && test(square) ? [i] : [],
    );
  const empty = at((square) => square.fill === undefined);
  const suggested = at((square) => square.suggested === true);
  if (document.meta.title.trim() === "")
    problems.push({ code: "TITLE_MISSING" });
  if (empty.length > 0) problems.push({ code: "SQUARE_EMPTY", squares: empty });
  if (suggested.length > 0)
    problems.push({ code: "SUGGESTION_NOT_ACCEPTED", squares: suggested });
  const missing = entries.filter((e) => e.letters !== null && e.clue === null);
  const waiting = entries.filter((e) => e.clue?.accepted === false);
  const place = ({ dir, row, col }: (typeof entries)[number]) => ({
    dir,
    row,
    col,
  });
  if (missing.length > 0)
    problems.push({ code: "CLUE_MISSING", entries: missing.map(place) });
  if (waiting.length > 0)
    problems.push({ code: "CLUE_NOT_ACCEPTED", entries: waiting.map(place) });
  return problems;
}

function migrate(json: unknown): StudioDocument {
  const version = (json as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (typeof version !== "number") throw new Error("not a Studio puzzle");
  if (version > 1) throw new SchemaTooNew("saved by a newer version of Crossy");
  return json as StudioDocument;
}

export const fakeRules: DocumentRules = {
  createDocument,
  apply,
  diff,
  patch,
  derive,
  check,
  warnings: () => [],
  migrate,
};

/** A document from drawn rows: "." empty, "#" black, a letter filled. For tests and lab pages. */
export function drawn(
  rows: readonly string[],
  options: Partial<NewPuzzleOptions> = {},
): StudioDocument {
  const document = createDocument({
    rows: rows.length,
    cols: rows[0]?.length ?? 0,
    preset: "custom",
    symmetry: "none",
    ...options,
  });
  const squares = [...rows.join("")].map((c): Square => {
    if (c === "#") return { kind: "block" };
    return c === "." ? { kind: "open" } : { kind: "open", fill: toFill(c) };
  });
  return { ...document, grid: { ...document.grid, squares } };
}

/** The grid as drawn rows, for reading in a test. A rebus shows its first letter. */
export function drawing(document: StudioDocument): string[] {
  const { rows, cols, squares } = document.grid;
  const all = squares
    .map((s) => {
      if (s.kind !== "open") return s.kind === "block" ? "#" : " ";
      return s.fill === undefined ? "." : fromFill(s.fill).charAt(0);
    })
    .join("");
  return Array.from({ length: rows }, (_, r) =>
    all.slice(r * cols, (r + 1) * cols),
  );
}
