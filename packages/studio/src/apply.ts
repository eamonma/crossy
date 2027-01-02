// What each command does. Pure: the same document and command give the same result, and that result
// passes every check (INV-S4). A command the document cannot take, or that changes nothing, gives
// the same document back, so `===` tells whether anything happened. Parts that did not change are
// shared with the old document. A field this version does not know is kept (INV-S15).
import { toFill } from "@crossy/protocol/studio";
import type {
  AnswerRecord,
  Clue,
  Fill,
  Letters,
  Meta,
  OpenSquare,
  Place,
  Square,
  StudioDocument,
} from "@crossy/protocol/studio";
import { same } from "./canonical";
import { isBlank, normalParts } from "./clue";
import type { AnswerCommand, Command, GridCommand } from "./commands";
import { asThemeEntry, clampSide } from "./create";
import { derive } from "./derive";
import { cut, isLetters, lettersOf, LIMITS } from "./letters";
import { withLook, withLookOnGrid } from "./look/rules";
import { partnersOf } from "./symmetry";
import {
  isClue,
  isEmptyRecord,
  isPlace,
  isRuleValue,
  isRun,
  isScore,
  isWordLists,
} from "./validate";

export function apply(
  document: StudioDocument,
  command: Command,
): StudioDocument {
  switch (command.type) {
    case "fill":
    case "clear":
    case "accept":
    case "lock":
    case "unlock":
    case "addBlock":
    case "removeBlock":
    case "setVoid":
    case "setCircle":
    case "setGiven":
    case "setShade":
    case "setBar":
    case "resize":
    case "suggest":
      return applyToGrid(document, command);
    case "addClue":
    case "editClue":
    case "acceptClue":
    case "setFinalClue":
    case "removeClue":
    case "moveClue":
    case "setAnswer":
    case "removeAnswer":
    case "addThemeEntry":
    case "removeThemeEntry":
      return applyToAnswers(document, command);
    case "exclude":
    case "allow": {
      const word = lettersOf(command.word);
      const others = document.autofill.excluded.filter((w) => w !== word);
      const excluded =
        command.type === "exclude" &&
        isLetters(word) &&
        others.length < LIMITS.excluded
          ? [...others, word].sort()
          : others;
      return withAutofill(document, { excluded });
    }
    case "setAutofill": {
      const { minScore, wordLists } = command.settings;
      return withAutofill(document, {
        ...(isScore(minScore) && { minScore }),
        ...(isWordLists(wordLists) && { wordLists }),
      });
    }
    case "setRule": {
      const taken = Object.entries(command.rules).filter(([key, value]) =>
        isRuleValue[key]?.(value),
      );
      const rules = { ...document.rules, ...Object.fromEntries(taken) };
      return same(rules, document.rules) ? document : { ...document, rules };
    }
    case "setMeta": {
      const meta = withMeta(document.meta, command.meta);
      return same(meta, document.meta) ? document : { ...document, meta };
    }
    case "ownNames": {
      const { bylineFrom, copyrightFrom } = document.meta;
      if (bylineFrom === undefined && copyrightFrom === undefined)
        return document;
      const meta = omit(document.meta, "bylineFrom", "copyrightFrom");
      return { ...document, meta };
    }
    case "setLook":
      return withLook(document, command.look);
    case "setNotes": {
      const notes = cut(command.notes, LIMITS.notes);
      if (notes === (document.notes ?? "")) return document;
      return notes === "" ? omit(document, "notes") : { ...document, notes };
    }
  }
}

/** A copy with some fields left out. */
function omit<T extends object, K extends keyof T>(
  value: T,
  ...keys: readonly K[]
): Omit<T, K> {
  const copy = { ...value };
  for (const key of keys) delete copy[key];
  return copy;
}

function withAutofill(
  document: StudioDocument,
  settings: Partial<StudioDocument["autofill"]>,
): StudioDocument {
  const autofill = { ...document.autofill, ...settings };
  return same(autofill, document.autofill)
    ? document
    : { ...document, autofill };
}

function withMeta(
  before: Meta,
  change: Extract<Command, { type: "setMeta" }>["meta"],
): Meta {
  const meta = { ...before };
  for (const key of ["title", "byline"] as const) {
    const line = change[key];
    if (line !== undefined) meta[key] = cut(line, LIMITS.line);
  }
  for (const key of ["editor", "copyright", "blurb", "date"] as const) {
    const line = change[key];
    if (line === undefined) continue;
    const kept = cut(line, key === "blurb" ? LIMITS.paragraph : LIMITS.line);
    if (kept === "") delete meta[key];
    else meta[key] = kept;
  }
  if (meta.byline !== before.byline) delete meta.bylineFrom;
  if (meta.copyright !== before.copyright) delete meta.copyrightFrom;
  return meta;
}

// ---------------------------------------------------------------- the grid

function applyToGrid(
  document: StudioDocument,
  command: GridCommand,
): StudioDocument {
  const { rows, cols } = document.grid;
  const squares = [...document.grid.squares];

  /** Change the open squares among some; the change gets each one's place in the list. */
  const eachOpen = (
    indexes: readonly number[],
    change: (square: OpenSquare, n: number) => Square,
  ): void =>
    indexes.forEach((i, n) => {
      const square = squares[i];
      if (square?.kind === "open") squares[i] = change(square, n);
    });

  /** A bar on any side of a square. A black square there would take it off. */
  const hasBar = (i: number): boolean => {
    const bar = (n: number, side: "barRight" | "barBelow"): boolean => {
      const square = squares[n];
      return square?.kind === "open" && square[side] === true;
    };
    return (
      bar(i, "barRight") ||
      bar(i, "barBelow") ||
      (i % cols > 0 && bar(i - 1, "barRight")) ||
      bar(i - cols, "barBelow")
    );
  };

  /** A square and its partners, without those outside the grid. */
  const withPartners = (i: number): number[] =>
    [i, ...partnersOf({ rows, cols }, document.rules.symmetry, i)].filter(
      (n) => squares[n]!.kind !== "void",
    );

  switch (command.type) {
    case "fill":
      eachOpen(command.squares, (square, n) => {
        const letters = valueOf(command.values[n]);
        if (letters === null || square.locked) return square;
        // The same letter keeps its standing, unless it was only suggested.
        if (square.fill === letters && !square.suggested) return square;
        return { ...withoutLetter(square), fill: letters };
      });
      break;
    case "clear":
      eachOpen(command.squares, (square) =>
        square.locked || square.fill === undefined
          ? square
          : withoutLetter(square),
      );
      break;
    case "accept":
      eachOpen(command.squares, accepted);
      for (const i of command.squares)
        if (isSuggestedBlock(squares[i])) squares[i] = { kind: "block" };
      break;
    case "lock":
      eachOpen(command.squares, (square) =>
        square.fill === undefined || square.locked
          ? square
          : { ...accepted(square), locked: true },
      );
      break;
    case "unlock":
      eachOpen(command.squares, (square) => marked(square, "locked", false));
      break;
    case "addBlock":
    case "removeBlock": {
      const adding = command.type === "addBlock";
      for (const i of command.squares) {
        if (squares[i] === undefined) continue;
        const group = command.alone
          ? [i].filter((n) => squares[n]!.kind !== "void")
          : withPartners(i);
        // A square outside the grid has no black square to place, nor its partners.
        if (!group.includes(i)) continue;
        // Together or not at all, so a lock never leaves the pattern lopsided.
        if (adding && group.some((n) => isLocked(squares[n]!))) continue;
        for (const n of group)
          if (
            (squares[n]!.kind === "block") !== adding ||
            isSuggestedBlock(squares[n])
          )
            squares[n] = { kind: adding ? "block" : "open" };
      }
      break;
    }
    case "setVoid":
      for (const i of command.squares) {
        const square = squares[i];
        if (square === undefined || isLocked(square)) continue;
        if ((square.kind === "void") !== command.on)
          squares[i] = { kind: command.on ? "void" : "open" };
      }
      break;
    case "setCircle":
      eachOpen(command.squares, (square) =>
        marked(square, "circle", command.on),
      );
      break;
    case "setGiven":
      eachOpen(command.squares, (square) =>
        marked(square, "given", command.on && square.fill !== undefined),
      );
      break;
    case "setShade": {
      const shade = cut(command.shade ?? "", LIMITS.line);
      eachOpen(command.squares, (square) => {
        if ((square.shade ?? "") === shade) return square;
        return shade === "" ? omit(square, "shade") : { ...square, shade };
      });
      break;
    }
    case "setBar":
      eachOpen([command.square], (square) =>
        marked(square, command.side, command.on),
      );
      break;
    case "resize": {
      const next = {
        rows: clampSide(command.rows),
        cols: clampSide(command.cols),
      };
      if (next.rows === rows && next.cols === cols) break;
      const resized = Array.from(
        { length: next.rows * next.cols },
        (_, i): Square => {
          const row = Math.floor(i / next.cols);
          const col = i % next.cols;
          return (
            (row < rows && col < cols
              ? squares[row * cols + col]
              : undefined) ?? {
              kind: "open",
            }
          );
        },
      );
      return withGrid(document, {
        ...document.grid,
        ...next,
        squares: resized,
      });
    }
    case "suggest": {
      const { blocks, replacing = [] } = command;
      // The whole guard (INV-S16): the maker's letters, the black squares that are theirs or held, and
      // with them every lock, are not free.
      const freeBlocks =
        blocks === undefined
          ? new Set<number>()
          : derive(document).slices.suggestedBlocks;
      const takesLetter = (square: Square): square is OpenSquare =>
        square.kind === "open" &&
        (square.fill === undefined || square.suggested === true);

      for (const i of replacing) {
        const square = squares[i];
        if (square?.kind === "open" && square.suggested)
          squares[i] = withoutLetter(square);
        // Its partners are black squares as free as it is, or none: otherwise it would be held.
        else if (freeBlocks.has(i))
          for (const n of withPartners(i))
            if (freeBlocks.has(n)) squares[n] = { kind: "open" };
      }
      for (const i of blocks ?? []) {
        if (squares[i] === undefined || squares[i].kind === "void") continue;
        const missing = withPartners(i).filter(
          (n) => squares[n]!.kind !== "block",
        );
        if (missing.every((n) => takesLetter(squares[n]!) && !hasBar(n)))
          for (const n of missing)
            squares[n] = { kind: "block", suggested: true };
      }

      const { runs } = document.autofill;
      if (!isRun(command.run)) break;
      const run = Math.max(0, ...Object.keys(runs).map(Number)) + 1;
      eachOpen(command.squares, (square, n) => {
        const letters = valueOf(command.values[n]);
        if (letters === null || !takesLetter(square)) return square;
        return {
          ...withoutLetter(square),
          fill: letters,
          suggested: true,
          run,
        };
      });
      return withGrid(
        document,
        { ...document.grid, squares },
        { ...runs, [run]: command.run },
      );
    }
  }
  return withGrid(document, { ...document.grid, squares });
}

const isSuggestedBlock = (square: Square | undefined): boolean =>
  square?.kind === "block" && square.suggested === true;

const isLocked = (square: Square): boolean =>
  square.kind === "open" && square.locked === true;

function valueOf(value: string | undefined): Fill | null {
  const letters = lettersOf(value ?? "").slice(0, 10);
  return letters === "" ? null : toFill(letters);
}

/** The square with no letter, and so no standing for one. Its marks stay. */
function withoutLetter(square: OpenSquare): OpenSquare {
  return omit(square, "fill", "suggested", "run", "locked", "given");
}

const accepted = (square: OpenSquare): OpenSquare =>
  marked(square, "suggested", false);

function marked(
  square: OpenSquare,
  mark: "suggested" | "locked" | "given" | "circle" | "barRight" | "barBelow",
  on: boolean,
): OpenSquare {
  if ((square[mark] === true) === on) return square;
  if (on) return { ...square, [mark]: true };
  return omit(square, mark);
}

/**
 * The document with a changed grid: bars that lost a side come off (check D5), runs with no letters left are
 * forgotten (D4), and a square that is gone takes its color with it.
 */
function withGrid(
  document: StudioDocument,
  { rows, cols, squares: changed, ...others }: StudioDocument["grid"],
  runs = document.autofill.runs,
): StudioDocument {
  const before = document.grid;
  const sameShape = rows === before.rows && cols === before.cols;
  const isOpen = (i: number): boolean => changed[i]?.kind === "open";
  const squares = changed.map((square, i) => {
    const was = sameShape ? before.squares[i] : undefined;
    if (square === was && square.kind !== "open") return square;
    const tidy = square.kind === "open" ? withoutLostBars(square, i) : square;
    // A bar put where it cannot be has come off again: the square never changed.
    return was !== undefined && same(tidy, was) ? was : tidy;
  });
  function withoutLostBars(square: OpenSquare, i: number): OpenSquare {
    const right = i % cols < cols - 1 && isOpen(i + 1);
    const kept = right ? square : marked(square, "barRight", false);
    return isOpen(i + cols) ? kept : marked(kept, "barBelow", false);
  }
  if (sameShape && squares.every((square, i) => square === before.squares[i]))
    return document;

  const next = { ...document, grid: { ...others, rows, cols, squares } };
  return withLookOnGrid(withRunsInUse(next, runs));
}

/** The document with only the runs that still have letters in the grid (D4). */
export function withRunsInUse(
  document: StudioDocument,
  runs = document.autofill.runs,
): StudioDocument {
  const used = new Set(
    document.grid.squares.map((square) =>
      square.kind === "open" ? square.run : undefined,
    ),
  );
  const kept = Object.entries(runs).filter(([run]) => used.has(Number(run)));
  return withAutofill(document, { runs: Object.fromEntries(kept) });
}

// ---------------------------------------------------------------- answers and clues

function applyToAnswers(
  document: StudioDocument,
  command: AnswerCommand,
): StudioDocument {
  if (command.type === "addThemeEntry")
    return withRecord(document, lettersOf(command.answer), (record) =>
      asThemeEntry(record ?? { clues: [] }, command.answer, command.required),
    );

  const { letters } = command;
  switch (command.type) {
    case "addClue": {
      const { parts, ...rest } = command.clue;
      const clue: Clue = {
        ...rest,
        parts: normalParts(parts),
        accepted: command.clue.source === "maker",
      };
      const taken = Object.values(document.answers).some((record) =>
        record.clues.some((other) => other.id === clue.id),
      );
      if (taken || !isClue(clue)) return document;
      return withRecord(document, letters, (record) => {
        const clues = record?.clues ?? [];
        if (clues.length >= LIMITS.clues) return record;
        return at({ ...record, clues: [...clues, clue] }, command.at);
      });
    }
    case "editClue":
      return withClue(
        document,
        letters,
        command.clueId,
        (clue) => {
          const next = { ...clue };
          if (command.parts !== undefined) {
            const parts = normalParts(command.parts);
            if (!same(parts, clue.parts)) {
              next.parts = parts;
              if (clue.source !== "maker") next.edited = true;
            }
          }
          if (command.difficulty === null) delete next.difficulty;
          else if (command.difficulty !== undefined)
            next.difficulty = command.difficulty;
          if (command.ignoredWarnings?.length === 0)
            delete next.ignoredWarnings;
          else if (command.ignoredWarnings !== undefined)
            next.ignoredWarnings = [...command.ignoredWarnings];
          return isClue(next) ? next : clue;
        },
        command.at,
      );
    case "acceptClue":
      return withClue(document, letters, command.clueId, (clue) => ({
        ...clue,
        accepted: true,
      }));
    case "setFinalClue":
      return withRecord(document, letters, (record) => {
        if (record === undefined) return record;
        if (command.clueId === null) return omit(record, "final");
        const clue = record.clues.find((c) => c.id === command.clueId);
        return clue?.accepted && !isBlank(clue)
          ? { ...record, final: clue.id }
          : record;
      });
    case "removeClue":
      return withRecord(document, letters, (record) => {
        if (record === undefined) return record;
        const clues = record.clues.filter((c) => c.id !== command.clueId);
        const kept =
          record.final === command.clueId ? omit(record, "final") : record;
        return { ...kept, clues };
      });
    case "moveClue":
      return withRecord(document, letters, (record) => {
        const clue = record?.clues.find((c) => c.id === command.clueId);
        if (record === undefined || clue === undefined) return record;
        const clues = record.clues.filter((c) => c !== clue);
        clues.splice(Math.max(0, Math.trunc(command.to) || 0), 0, clue);
        return { ...record, clues };
      });
    case "setAnswer":
      return withRecord(document, letters, (record) =>
        at(
          withFields(record ?? { clues: [] }, letters, command.fields),
          command.at,
        ),
      );
    case "removeAnswer":
      return withRecord(document, letters, () => undefined);
    case "removeThemeEntry":
      return withRecord(document, letters, (record) => {
        if (!record?.themeEntry && !record?.revealer) return record;
        const rest = omit(record, "themeEntry", "revealer", "required");
        // A written form alone is worth keeping only for an entry that uses it. Without this a
        // theme entry removed before it was placed would stay among the words not in the grid.
        const said = omit(rest, "answer", "enumeration");
        const waiting = derive(document).notInGrid.includes(letters);
        return waiting && isEmptyRecord(said) ? undefined : rest;
      });
  }
}

/** Change one record. Undefined, or a record with nothing in it, takes it out. */
function withRecord(
  document: StudioDocument,
  letters: Letters,
  change: (record: AnswerRecord | undefined) => AnswerRecord | undefined,
): StudioDocument {
  if (!isLetters(letters)) return document;
  const before = document.answers[letters];
  const after = change(before);
  const kept = after === undefined || isEmptyRecord(after) ? undefined : after;
  if (kept === before) return document;
  const others = omit(document.answers, letters);
  if (kept === undefined) return { ...document, answers: others };
  if (before === undefined) {
    if (Object.keys(others).length >= LIMITS.answers) return document;
  } else {
    // Where the maker was is worth saving only with something they changed there.
    const place = before.lastEntry;
    if (
      same(
        place === undefined
          ? omit(kept, "lastEntry")
          : { ...kept, lastEntry: place },
        before,
      )
    )
      return document;
  }
  return { ...document, answers: { ...document.answers, [letters]: kept } };
}

function withClue(
  document: StudioDocument,
  letters: Letters,
  clueId: string,
  change: (clue: Clue) => Clue,
  place?: Place,
): StudioDocument {
  return withRecord(document, letters, (record) =>
    record?.clues.some((clue) => clue.id === clueId)
      ? at(
          {
            ...record,
            clues: record.clues.map((clue) =>
              clue.id === clueId ? change(clue) : clue,
            ),
          },
          place,
        )
      : record,
  );
}

const at = (record: AnswerRecord, place: Place | undefined): AnswerRecord =>
  isPlace(place) ? { ...record, lastEntry: place } : record;

type Fields = Extract<AnswerCommand, { type: "setAnswer" }>["fields"];

function withFields(
  before: AnswerRecord,
  letters: Letters,
  fields: Fields,
): AnswerRecord {
  const record = { ...before };
  const { answer, revealer, required } = fields;
  if (answer === null || answer === "") delete record.answer;
  // The written form can only be one that spells these letters (INV-S14).
  else if (
    answer !== undefined &&
    answer.length <= LIMITS.letters * 2 &&
    lettersOf(answer) === letters
  )
    record.answer = answer;
  for (const key of ["enumeration", "explanation", "note"] as const) {
    const text = fields[key];
    if (text === undefined) continue;
    if (text === null || text === "") delete record[key];
    else
      record[key] = cut(
        text,
        key === "enumeration" ? LIMITS.line : LIMITS.paragraph,
      );
  }
  if (revealer) record.revealer = true;
  else if (revealer !== undefined) delete record.revealer;
  if (required === null) delete record.required;
  else if (required !== undefined) record.required = required;
  return record;
}
