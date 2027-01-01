/**
 * Conformance vector runner (PROTOCOL.md §13; conventions in vectors/README.md).
 *
 * The engine is unimplemented until Wave 2.1a, so case execution is gated by a
 * checked skip manifest (../vectors.skip.json): every discovered family must be
 * either bound to an engine entry point or listed in the manifest, and guard tests
 * fail the build if the manifest goes stale (a listed family gains an engine
 * implementation, or loses its vector files). Skipped cases show up as skips in
 * the vitest summary instead of masquerading as passes.
 *
 * `it.fails` was rejected: vitest reports expected failures as passes, which reads
 * as an implemented engine, and it cannot tell "unimplemented" apart from a broken
 * runner or a malformed vector file. Here, discovery and shape validation are hard
 * passes; only execution is skipped, and only under the guarded manifest.
 *
 * Two skip reasons live in the manifest, kept apart on purpose. `families` are
 * skipped-until-engine: bound to packages/engine at Wave 2.1a, then removed from the
 * manifest. `foreign.families` have a consumer that is never packages/engine (the
 * client-store family runs in apps/web and the iOS store; PROTOCOL.md §13,
 * vectors/README.md), so this runner discovers and shape-validates them but never
 * executes them, and they never leave the manifest. Separating the two means the
 * Wave 2.1a rebind (which drains `families` and replaces the coarse export guard with
 * per-family checks) never has to reason about the foreign set.
 *
 * Test files are exempt from the INV-9 purity rule (.dependency-cruiser.cjs), so
 * node:fs / node:path are allowed here; packages/engine/src non-test code still
 * imports nothing.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  applyWithCompletion,
  applyWithVote,
  backspaceTarget,
  DEFAULT_NAVIGATION_PREFS,
  getNextCell,
  matches,
  numberGrid,
  reduce,
  spaceTarget,
  tabTarget,
  typingAdvance,
  wordBounds,
} from "./index";
import type {
  BoardState,
  CastCheckVote,
  Cell,
  CellSet,
  CheckProposal,
  CheckPuzzle,
  CheckVote,
  Command,
  Direction,
  ExpireCheckVote,
  Grid,
  NavigationPrefs,
  Pattern,
  Solution,
  Toward,
  VoteCommand,
} from "./index";

const here = dirname(fileURLToPath(import.meta.url));
const vectorsRoot = resolve(here, "../../../vectors/v1");
const manifestPath = resolve(here, "../vectors.skip.json");

const FAMILIES = [
  "reducer",
  "comparator",
  "navigation",
  "completion",
  "check",
  "numbering",
  "client-store",
  "clue-runs",
] as const;
type Family = (typeof FAMILIES)[number];

/**
 * Wave 2.1a binds implemented families to engine entry points here, removes them
 * from vectors.skip.json, and implements the per-family assertions. A foreign family
 * (vectors.skip.json `foreign`, e.g. client-store) stays `null` forever: its consumer
 * is a client store, not packages/engine, so it is shape-validated here and executed
 * elsewhere.
 */
const bindings: Record<Family, ((vectorCase: JsonObject) => void) | null> = {
  reducer: runReducer,
  comparator: runComparator,
  navigation: runNavigation,
  completion: runCompletion,
  // Wave 15.1 rewrote the check contract to the attributed-majority vote flow (PROTOCOL.md
  // sections 6, 10; DESIGN.md D32) and unbound check. Wave 15.2 implemented the vote state
  // machine (applyWithVote) and rebinds check to it here, draining it from vectors.skip.json.
  check: runCheck,
  numbering: runNumbering,
  "client-store": null,
  "clue-runs": null,
};

type JsonObject = Record<string, unknown>;

function isObject(x: unknown): x is JsonObject {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function isString(x: unknown): x is string {
  return typeof x === "string";
}

function isInt(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x);
}

function isIntArray(x: unknown): x is number[] {
  return Array.isArray(x) && x.every(isInt);
}

function isStringArray(x: unknown): x is string[] {
  return Array.isArray(x) && x.every(isString);
}

/** Sparse map of decimal cell index to {v, by, p?, h?} (vectors/README.md). */
function isCellMap(x: unknown): boolean {
  if (!isObject(x)) return false;
  return Object.entries(x).every(([key, cell]) => {
    if (!/^\d+$/.test(key) || !isObject(cell)) return false;
    return (
      (cell.v === null || isString(cell.v)) &&
      (cell.by === null || isString(cell.by)) &&
      (cell.p === undefined || typeof cell.p === "boolean") &&
      (cell.h === undefined || cell.h === null || isString(cell.h))
    );
  });
}

/** Sparse map of decimal cell index to string (navigation fills). */
function isFillMap(x: unknown): boolean {
  if (!isObject(x)) return false;
  return Object.entries(x).every(
    ([key, value]) => /^\d+$/.test(key) && isString(value),
  );
}

/** Sparse map of decimal cell index to a non-empty solution string. */
function isSolutionMap(x: unknown): boolean {
  if (!isObject(x)) return false;
  return Object.entries(x).every(
    ([key, value]) => /^\d+$/.test(key) && isString(value) && value.length > 0,
  );
}

/** Sparse map of decimal square index to an integer (numbering). */
function isIntMap(x: unknown): x is Record<string, number> {
  if (!isObject(x)) return false;
  return Object.entries(x).every(
    ([key, value]) => /^\d+$/.test(key) && isInt(value),
  );
}

/** The store sync states (client-store family; vectors/README.md). */
const SYNC_STATES = ["live", "resyncing", "reconnecting"] as const;

/** An overlay entry: {commandId, cell, value}; extra fields ignored. */
function isOverlayEntry(x: unknown): boolean {
  return (
    isObject(x) &&
    isString(x.commandId) &&
    isInt(x.cell) &&
    (x.value === null || isString(x.value))
  );
}

/** given.overlay entries may carry an optional boolean `agedOut`. */
function isGivenOverlay(x: unknown): boolean {
  return (
    Array.isArray(x) &&
    x.every(
      (e) =>
        isOverlayEntry(e) &&
        ((e as JsonObject).agedOut === undefined ||
          typeof (e as JsonObject).agedOut === "boolean"),
    )
  );
}

/** Sparse map of decimal cell index to a rendered value (string or null). */
function isRenderMap(x: unknown): boolean {
  if (!isObject(x)) return false;
  return Object.entries(x).every(
    ([key, value]) => /^\d+$/.test(key) && (value === null || isString(value)),
  );
}

/** then.send is an ordered list of outbound frames, each with a string type. */
function isSendList(x: unknown): boolean {
  return Array.isArray(x) && x.every((f) => isObject(f) && isString(f.type));
}

function reducerShapeProblems(c: JsonObject): string[] {
  const problems: string[] = [];
  if (!isString(c.name)) problems.push("name: string required");
  if (!isObject(c.given)) {
    problems.push("given: object required");
  } else {
    const g = c.given;
    if (!isInt(g.cols)) problems.push("given.cols: integer required");
    if (!isInt(g.rows)) problems.push("given.rows: integer required");
    if (!isIntArray(g.blocks)) problems.push("given.blocks: int[] required");
    if (!isString(g.status)) problems.push("given.status: string required");
    if (!isInt(g.seq)) problems.push("given.seq: integer required");
    if (g.cells !== undefined && !isCellMap(g.cells))
      problems.push("given.cells: sparse map of cell index to {v, by}");
    if (
      g.firstFillAt !== undefined &&
      g.firstFillAt !== null &&
      !isString(g.firstFillAt)
    )
      problems.push("given.firstFillAt: string or null");
  }
  if (
    !Array.isArray(c.when) ||
    c.when.length === 0 ||
    !c.when.every((w) => isObject(w) && isString(w.type))
  ) {
    problems.push("when: non-empty array of commands, each with a string type");
  }
  if (!isObject(c.then)) {
    problems.push("then: object required");
  } else {
    const t = c.then;
    if (
      !Array.isArray(t.events) ||
      !t.events.every((e) => isObject(e) && isString(e.type) && isInt(e.seq))
    )
      problems.push("then.events: array of events, each with type and seq");
    if (!isObject(t.state)) problems.push("then.state: object required");
  }
  return problems;
}

function comparatorShapeProblems(c: JsonObject): string[] {
  const problems: string[] = [];
  if (!isString(c.solution) || c.solution.length === 0)
    problems.push("solution: non-empty string required");
  if (!isStringArray(c.accept)) problems.push("accept: string[] required");
  if (!isStringArray(c.reject)) problems.push("reject: string[] required");
  return problems;
}

/**
 * The navigation operations (vectors/README.md `when.op`). Absent `op` means
 * `advance`, the seed's single-cell getNextCell, so the 12 seed cases stay
 * byte-identical. Each op fixes its own `when` inputs and `then` outputs.
 */
const NAV_OPS = [
  "advance",
  "wordBounds",
  "tab",
  "typing",
  "backspace",
  "space",
] as const;

/**
 * Navigation cases are closed shapes (vectors/README.md): every key outside these sets is a
 * shape failure, so a port that silently ignored a new input could not pass a case it never
 * executed. `when` and `then` keys are per op; `prefs` keys are the engine's NavigationPrefs.
 */
const NAV_CASE_KEYS = ["name", "given", "when", "then"];
const NAV_GIVEN_KEYS = ["cols", "rows", "blocks", "fills"];
const NAV_WHEN_KEYS: Record<string, readonly string[]> = {
  advance: ["op", "direction", "from", "toward", "canEscapeWord"],
  wordBounds: ["op", "direction", "from"],
  tab: ["op", "direction", "from", "toward", "prefs"],
  typing: ["op", "direction", "from", "hadLetter", "prefs"],
  backspace: ["op", "direction", "from", "prefs"],
  space: ["op", "direction", "from", "prefs"],
};
const NAV_THEN_KEYS: Record<string, readonly string[]> = {
  advance: ["cell"],
  wordBounds: ["start", "end"],
  tab: ["cell", "direction"],
  typing: ["cell", "direction"],
  backspace: ["cell", "direction"],
  space: ["cell", "direction", "clear"],
};
const NAV_PREFS_KEYS = [
  "skipFilledInWord",
  "endOfWord",
  "backspaceIntoPreviousWord",
  "space",
  "skipFinishedClues",
];

function unknownKeys(
  obj: JsonObject,
  allowed: readonly string[],
  where: string,
): string[] {
  return Object.keys(obj)
    .filter((key) => !allowed.includes(key))
    .map((key) => `${where}: unknown key "${key}"`);
}

function navigationShapeProblems(c: JsonObject): string[] {
  const problems: string[] = [];
  problems.push(...unknownKeys(c, NAV_CASE_KEYS, "case"));
  if (!isString(c.name)) problems.push("name: string required");
  if (!isObject(c.given)) {
    problems.push("given: object required");
  } else {
    const g = c.given;
    problems.push(...unknownKeys(g, NAV_GIVEN_KEYS, "given"));
    if (!isInt(g.cols) || g.cols < 0)
      problems.push("given.cols: non-negative integer required");
    if (!isInt(g.rows) || g.rows < 0)
      problems.push("given.rows: non-negative integer required");
    if (!isIntArray(g.blocks)) problems.push("given.blocks: int[] required");
    if (g.fills !== undefined && !isFillMap(g.fills))
      problems.push("given.fills: sparse map of cell index to string");
  }
  if (!isObject(c.when)) {
    problems.push("when: object required");
    return problems;
  }
  const w = c.when;
  const op = w.op === undefined ? "advance" : w.op;
  if (!isString(op) || !(NAV_OPS as readonly string[]).includes(op))
    problems.push(
      `when.op: one of ${NAV_OPS.join(", ")} (absent means advance)`,
    );
  // Every op names a direction and a starting cell.
  if (w.direction !== "across" && w.direction !== "down")
    problems.push('when.direction: "across" or "down" required');
  if (!isInt(w.from)) problems.push("when.from: integer required");
  if (!isObject(c.then)) {
    problems.push("then: object required");
    return problems;
  }
  const t = c.then;
  const whenKeys = isString(op) ? NAV_WHEN_KEYS[op] : undefined;
  const thenKeys = isString(op) ? NAV_THEN_KEYS[op] : undefined;
  if (whenKeys !== undefined)
    problems.push(...unknownKeys(w, whenKeys, "when"));
  if (thenKeys !== undefined)
    problems.push(...unknownKeys(t, thenKeys, "then"));
  // Op-specific `when` inputs and `then` outputs (vectors/README.md table).
  switch (op) {
    case "advance":
      if (w.toward !== "forward" && w.toward !== "backward")
        problems.push('when.toward: "forward" or "backward" required');
      if (w.canEscapeWord !== undefined && typeof w.canEscapeWord !== "boolean")
        problems.push("when.canEscapeWord: boolean when present");
      if (!isInt(t.cell)) problems.push("then.cell: integer required");
      break;
    case "tab":
      if (w.toward !== "forward" && w.toward !== "backward")
        problems.push('when.toward: "forward" or "backward" required');
      if (!isInt(t.cell)) problems.push("then.cell: integer required");
      // tab pins the landing clue's axis: the cycle crosses axes (vectors/README.md).
      if (t.direction !== "across" && t.direction !== "down")
        problems.push('then.direction: "across" or "down" required');
      if (w.prefs !== undefined) problems.push(...navPrefsProblems(w.prefs));
      break;
    case "wordBounds":
      if (!isInt(t.start)) problems.push("then.start: integer required");
      if (!isInt(t.end)) problems.push("then.end: integer required");
      break;
    case "typing":
    case "backspace":
      if (!isInt(t.cell)) problems.push("then.cell: integer required");
      // A pref can send either op across axes, so the landing axis is assertable.
      if (
        t.direction !== undefined &&
        t.direction !== "across" &&
        t.direction !== "down"
      )
        problems.push('then.direction: "across" or "down" when present');
      if (w.hadLetter !== undefined && typeof w.hadLetter !== "boolean")
        problems.push("when.hadLetter: boolean when present");
      if (w.prefs !== undefined) problems.push(...navPrefsProblems(w.prefs));
      break;
    case "space":
      if (!isInt(t.cell)) problems.push("then.cell: integer required");
      // The switch-direction pref changes the axis, so the landing axis is always pinned.
      if (t.direction !== "across" && t.direction !== "down")
        problems.push('then.direction: "across" or "down" required');
      if (typeof t.clear !== "boolean")
        problems.push("then.clear: boolean required");
      if (w.prefs !== undefined) problems.push(...navPrefsProblems(w.prefs));
      break;
  }
  return problems;
}

/** `when.prefs`: a closed record of optional NavigationPrefs keys (vectors/README.md). */
function navPrefsProblems(prefs: unknown): string[] {
  if (!isObject(prefs)) return ["when.prefs: object when present"];
  const problems = unknownKeys(prefs, NAV_PREFS_KEYS, "when.prefs");
  if (
    prefs.skipFilledInWord !== undefined &&
    typeof prefs.skipFilledInWord !== "boolean"
  )
    problems.push("when.prefs.skipFilledInWord: boolean when present");
  if (
    prefs.endOfWord !== undefined &&
    prefs.endOfWord !== "firstBlank" &&
    prefs.endOfWord !== "nextClue"
  )
    problems.push(
      'when.prefs.endOfWord: "firstBlank" or "nextClue" when present',
    );
  if (
    prefs.backspaceIntoPreviousWord !== undefined &&
    typeof prefs.backspaceIntoPreviousWord !== "boolean"
  )
    problems.push("when.prefs.backspaceIntoPreviousWord: boolean when present");
  if (
    prefs.space !== undefined &&
    prefs.space !== "clearAndAdvance" &&
    prefs.space !== "switchDirection"
  )
    problems.push(
      'when.prefs.space: "clearAndAdvance" or "switchDirection" when present',
    );
  if (
    prefs.skipFinishedClues !== undefined &&
    typeof prefs.skipFinishedClues !== "boolean"
  )
    problems.push("when.prefs.skipFinishedClues: boolean when present");
  return problems;
}

/**
 * Completion cases carry the reducer fields plus `given.solution` (the comparator
 * needs it) and may assert a `gameCompleted` event, which the reducer shape never
 * emits. That is why completion is its own family (vectors/README.md).
 */
function completionShapeProblems(c: JsonObject): string[] {
  const problems: string[] = [];
  if (!isString(c.name)) problems.push("name: string required");
  if (!isObject(c.given)) {
    problems.push("given: object required");
  } else {
    const g = c.given;
    if (!isInt(g.cols)) problems.push("given.cols: integer required");
    if (!isInt(g.rows)) problems.push("given.rows: integer required");
    if (!isIntArray(g.blocks)) problems.push("given.blocks: int[] required");
    if (!isString(g.status)) problems.push("given.status: string required");
    if (!isInt(g.seq)) problems.push("given.seq: integer required");
    if (!isSolutionMap(g.solution))
      problems.push(
        "given.solution: sparse map of cell index to non-empty string",
      );
    if (g.cells !== undefined && !isCellMap(g.cells))
      problems.push("given.cells: sparse map of cell index to {v, by}");
    if (
      g.firstFillAt !== undefined &&
      g.firstFillAt !== null &&
      !isString(g.firstFillAt)
    )
      problems.push("given.firstFillAt: string or null");
  }
  if (
    !Array.isArray(c.when) ||
    c.when.length === 0 ||
    !c.when.every((w) => isObject(w) && isString(w.type))
  ) {
    problems.push("when: non-empty array of commands, each with a string type");
  }
  if (!isObject(c.then)) {
    problems.push("then: object required");
  } else {
    const t = c.then;
    if (
      !Array.isArray(t.events) ||
      !t.events.every((e) => isObject(e) && isString(e.type) && isInt(e.seq))
    )
      problems.push("then.events: array of events, each with type and seq");
    if (!isObject(t.state)) problems.push("then.state: object required");
  }
  return problems;
}

/**
 * The open-vote shape (PROTOCOL §10, D32, vectors/README.md): null (no vote) or
 * `{openedSeq, by, electorate, approvals, rejections}`, the user arrays ascending ASCII
 * (INV-1). Present in `given.checkVote` and `then.state.checkVote`.
 */
function checkVoteShapeProblems(x: unknown, where: string): string[] {
  if (x === null) return [];
  if (!isObject(x))
    return [
      `${where}: null or {openedSeq, by, electorate, approvals, rejections}`,
    ];
  const problems: string[] = [];
  if (!isInt(x.openedSeq))
    problems.push(`${where}.openedSeq: integer required`);
  if (!isString(x.by)) problems.push(`${where}.by: string required`);
  if (!isStringArray(x.electorate))
    problems.push(`${where}.electorate: string[] required`);
  if (!isStringArray(x.approvals))
    problems.push(`${where}.approvals: string[] required`);
  if (!isStringArray(x.rejections))
    problems.push(`${where}.rejections: string[] required`);
  return problems;
}

/**
 * Check cases share the completion shape (they need `given.solution` for the comparator)
 * plus the room-check fields (PROTOCOL §10, D32, vectors/README.md): `given` may carry
 * standing `checkedWrong` marks, a `checkCount`, and an open `checkVote`; `then.state`
 * asserts the same `checkVote` shape; and a rejection follows the reducer convention
 * (`then.error` a string when present).
 */
function checkShapeProblems(c: JsonObject): string[] {
  const problems = completionShapeProblems(c);
  if (isObject(c.given)) {
    const g = c.given;
    if (g.checkedWrong !== undefined && !isIntArray(g.checkedWrong))
      problems.push("given.checkedWrong: int[] when present");
    if (g.checkCount !== undefined && !isInt(g.checkCount))
      problems.push("given.checkCount: integer when present");
    if (g.checkVote !== undefined)
      problems.push(...checkVoteShapeProblems(g.checkVote, "given.checkVote"));
  }
  if (isObject(c.then)) {
    if (isObject(c.then.state) && c.then.state.checkVote !== undefined)
      problems.push(
        ...checkVoteShapeProblems(
          c.then.state.checkVote,
          "then.state.checkVote",
        ),
      );
    if (c.then.error !== undefined && !isString(c.then.error))
      problems.push("then.error: string when present");
  }
  return problems;
}

/**
 * Client-store cases carry a store state (sequenced `seq` + `sync` + sparse `cells`
 * plus an `overlay`), a `when` sequence of local commands and server messages, and
 * the resulting `overlay`, `render`, `send`, `seq`, and `sync`. The encoding is
 * defined and normative in vectors/README.md. This family is foreign to the engine
 * (see the manifest `foreign` set); the runner shape-validates it but never executes
 * it here.
 */
function clientStoreShapeProblems(c: JsonObject): string[] {
  const problems: string[] = [];
  if (!isString(c.name)) problems.push("name: string required");
  if (!isObject(c.given)) {
    problems.push("given: object required");
  } else {
    const g = c.given;
    if (!isInt(g.seq)) problems.push("given.seq: integer required");
    if (
      !isString(g.sync) ||
      !(SYNC_STATES as readonly string[]).includes(g.sync)
    )
      problems.push(
        'given.sync: "live" | "resyncing" | "reconnecting" required',
      );
    if (!isInt(g.cols)) problems.push("given.cols: integer required");
    if (!isInt(g.rows)) problems.push("given.rows: integer required");
    if (!isIntArray(g.blocks)) problems.push("given.blocks: int[] required");
    if (g.cells !== undefined && !isCellMap(g.cells))
      problems.push("given.cells: sparse map of cell index to {v, by}");
    if (!isGivenOverlay(g.overlay))
      problems.push(
        "given.overlay: array of {commandId, cell, value, agedOut?}",
      );
  }
  if (
    !Array.isArray(c.when) ||
    c.when.length === 0 ||
    !c.when.every(
      (w) =>
        isObject(w) &&
        (w.source === "local" || w.source === "server") &&
        isString(w.type),
    )
  ) {
    problems.push(
      'when: non-empty array of steps, each { source: "local" | "server", type, ... }',
    );
  }
  if (!isObject(c.then)) {
    problems.push("then: object required");
  } else {
    const t = c.then;
    if (!isInt(t.seq)) problems.push("then.seq: integer required");
    if (
      !isString(t.sync) ||
      !(SYNC_STATES as readonly string[]).includes(t.sync)
    )
      problems.push(
        'then.sync: "live" | "resyncing" | "reconnecting" required',
      );
    if (!Array.isArray(t.overlay) || !t.overlay.every(isOverlayEntry))
      problems.push("then.overlay: array of {commandId, cell, value}");
    if (!isRenderMap(t.render))
      problems.push("then.render: sparse map of cell index to string or null");
    if (!isSendList(t.send))
      problems.push(
        "then.send: array of outbound frames, each with a string type",
      );
    // then.firstFillAt is the store's derived timer origin, asserted only where a case
    // lists it (PROTOCOL.md §6, vectors/README.md); string or null when present.
    if (
      t.firstFillAt !== undefined &&
      t.firstFillAt !== null &&
      !isString(t.firstFillAt)
    )
      problems.push("then.firstFillAt: string or null when present");
  }
  return problems;
}

/** The clue-style vocabulary, in the fixed order runs' `s` must follow (PROTOCOL.md §12, law 4). */
const CLUE_STYLES = ["b", "i", "sub", "sup"] as const;

/**
 * One `runs` entry: `{ t, s? }`. `t` is a non-empty string (law 3, no empty run); `s` is an
 * optional array over the style vocabulary, in the fixed b,i,sub,sup order (law 4), with no
 * duplicates and never empty (law 3). Adjacent-merge and projection are semantic and pinned by
 * the vectors' `then`, not by this shape check.
 */
function clueRunProblems(x: unknown, where: string): string[] {
  if (!isObject(x)) return [`${where}: object { t, s? } required`];
  const problems: string[] = [];
  if (!isString(x.t) || x.t.length === 0)
    problems.push(`${where}.t: non-empty string required (law 3)`);
  if (x.s !== undefined) {
    if (!isStringArray(x.s) || x.s.length === 0) {
      problems.push(
        `${where}.s: non-empty array of styles when present (law 3)`,
      );
    } else {
      const order = CLUE_STYLES as readonly string[];
      let lastRank = -1;
      const seen = new Set<string>();
      for (const style of x.s) {
        const rank = order.indexOf(style);
        if (rank === -1)
          problems.push(
            `${where}.s: unknown style "${style}"; one of ${order.join(", ")}`,
          );
        else if (rank <= lastRank)
          problems.push(
            `${where}.s: styles must be unique and ordered b,i,sub,sup (law 4), got "${style}"`,
          );
        else lastRank = rank;
        if (seen.has(style))
          problems.push(`${where}.s: duplicate style "${style}" (law 3)`);
        seen.add(style);
      }
    }
  }
  return problems;
}

/**
 * Clue-runs cases map a vendor-HTML clue string to `{ text, runs? }` (PROTOCOL.md §12). `given.raw`
 * is the raw clue string; `then.text` is the canonical plain projection; `then.runs`, present only
 * when the clue carries styling (law 2), is the minimal structured form. This family is foreign to
 * the engine (the manifest `foreign` set): the runner shape-validates it but never executes it here.
 * Its consumer is the clue-run parser and renderer in apps/web and iOS, not packages/engine.
 */
function clueRunsShapeProblems(c: JsonObject): string[] {
  const problems: string[] = [];
  if (!isString(c.name)) problems.push("name: string required");
  if (!isObject(c.given) || !isString(c.given.raw))
    problems.push("given.raw: string required");
  if (!isObject(c.then)) {
    problems.push("then: object required");
    return problems;
  }
  const t = c.then;
  if (!isString(t.text)) problems.push("then.text: string required");
  if (t.runs !== undefined) {
    if (!Array.isArray(t.runs) || t.runs.length === 0)
      problems.push("then.runs: non-empty array when present (law 2)");
    else
      t.runs.forEach((r, i) =>
        problems.push(...clueRunProblems(r, `then.runs[${i}]`)),
      );
  }
  return problems;
}

/** Numbering cases are closed shapes, like navigation's (vectors/README.md). */
const NUMBERING_GIVEN_KEYS = ["cols", "rows", "blocks", "voids", "bars"];

function numberingShapeProblems(c: JsonObject): string[] {
  const problems = unknownKeys(c, ["name", "given", "then"], "case");
  if (!isString(c.name)) problems.push("name: string required");
  if (!isObject(c.given)) {
    problems.push("given: object required");
  } else {
    const g = c.given;
    problems.push(...unknownKeys(g, NUMBERING_GIVEN_KEYS, "given"));
    if (!isInt(g.cols) || g.cols < 0)
      problems.push("given.cols: non-negative integer required");
    if (!isInt(g.rows) || g.rows < 0)
      problems.push("given.rows: non-negative integer required");
    if (!isIntArray(g.blocks)) problems.push("given.blocks: int[] required");
    if (g.voids !== undefined && !isIntArray(g.voids))
      problems.push("given.voids: int[] when present");
    if (
      g.bars !== undefined &&
      !(
        isIntMap(g.bars) &&
        Object.values(g.bars).every((b) => b === 1 || b === 2 || b === 3)
      )
    )
      problems.push("given.bars: sparse map of square index to 1, 2 or 3");
  }
  if (!isObject(c.then)) {
    problems.push("then: object required");
    return problems;
  }
  const t = c.then;
  problems.push(...unknownKeys(t, ["numbers", "across", "down"], "then"));
  if (!isIntMap(t.numbers))
    problems.push("then.numbers: sparse map of square index to integer");
  for (const direction of ["across", "down"] as const) {
    const entries = t[direction];
    if (
      !Array.isArray(entries) ||
      !entries.every(
        (e) =>
          isObject(e) &&
          isInt(e.number) &&
          isIntArray(e.squares) &&
          Object.keys(e).length === 2,
      )
    )
      problems.push(`then.${direction}: array of { number, squares }`);
  }
  return problems;
}

const shapeProblems: Record<Family, (c: JsonObject) => string[]> = {
  reducer: reducerShapeProblems,
  comparator: comparatorShapeProblems,
  navigation: navigationShapeProblems,
  completion: completionShapeProblems,
  check: checkShapeProblems,
  numbering: numberingShapeProblems,
  "client-store": clientStoreShapeProblems,
  "clue-runs": clueRunsShapeProblems,
};

// --- Engine binding: adapters between the vector JSON and the engine's own types ---
//
// The vectors are the shared source of truth; the engine owns a separate type world
// (INV-9, README.md). These adapters are the boundary that keeps them in agreement,
// exactly as an app adapter would: parse `given` into engine types, call the engine,
// serialize the result back to plain JSON, and assert it against `then`.

/** Build the immutable grid geometry from a case's `given`. */
function buildGrid(given: JsonObject): Grid {
  return {
    cols: given.cols as number,
    rows: given.rows as number,
    blocks: new Set(given.blocks as number[]),
  };
}

/** Build the reducer's starting board state; filledCount is derived from the fills. */
function buildBoardState(given: JsonObject): BoardState {
  const cells = new Map<number, Cell>();
  let filledCount = 0;
  const givenCells = given.cells as
    | Record<
        string,
        { v: string | null; by: string | null; p?: boolean; h?: string }
      >
    | undefined;
  if (givenCells !== undefined) {
    for (const [index, cell] of Object.entries(givenCells)) {
      // Absent `p` reads as ink (vectors/README.md, "Pencil encoding").
      cells.set(Number(index), {
        v: cell.v,
        by: cell.by,
        ...(cell.p === true ? { p: true as const } : {}),
        ...(cell.h === undefined ? {} : { h: cell.h }),
      });
      if (cell.v !== null) filledCount += 1;
    }
  }
  return {
    grid: buildGrid(given),
    status: given.status as BoardState["status"],
    seq: given.seq as number,
    firstFillAt:
      given.firstFillAt === undefined
        ? null
        : (given.firstFillAt as string | null),
    cells,
    filledCount,
    // Room-check fields (PROTOCOL §10): optional in `given`, defaulting to no marks, a
    // zero count, and no open vote, so every pre-check reducer/completion case stays valid.
    checkedWrong: new Set((given.checkedWrong as number[] | undefined) ?? []),
    checkCount: (given.checkCount as number | undefined) ?? 0,
    checkVote: buildCheckVote(given.checkVote),
  };
}

/**
 * Build the open vote from `given.checkVote` (PROTOCOL §10, D32): null or absent means no
 * vote. The documented state shape omits the proposal's `commandId` (internal to the
 * engine); default it, since the check vectors always open a vote from a null `given`.
 */
function buildCheckVote(raw: unknown): CheckVote | null {
  if (!isObject(raw)) return null;
  return {
    openedSeq: raw.openedSeq as number,
    by: raw.by as string,
    commandId: (raw.commandId as string | undefined) ?? "",
    electorate: raw.electorate as string[],
    approvals: raw.approvals as string[],
    rejections: raw.rejections as string[],
  };
}

/**
 * A `when` entry (wire command plus server meta) is the engine command as plain data. This
 * is the reducer/completion adapter: it maps the cell mutations and the legacy immediate
 * `checkPuzzle` (commandId only). The check family's vote commands go through
 * `asVoteCommand` below, which is the D32-aware adapter.
 */
function asCommand(w: JsonObject): Command | CheckPuzzle {
  if (w.type === "checkPuzzle")
    return { type: "checkPuzzle", commandId: w.commandId as string };
  if (w.type === "placeLetter")
    return {
      type: "placeLetter",
      commandId: w.commandId as string,
      cell: w.cell as number,
      value: w.value as string,
      ...(w.pencil === undefined ? {} : { pencil: w.pencil as boolean }),
      ...(w.hand === undefined ? {} : { hand: w.hand as string }),
      by: w.by as string,
      at: w.at as string,
    };
  return {
    type: "clearCell",
    commandId: w.commandId as string,
    cell: w.cell as number,
    by: w.by as string,
    at: w.at as string,
  };
}

/**
 * The check family's adapter (PROTOCOL §10, D32): the vote commands as plain data (INV-9).
 * `checkPuzzle` now carries the proposer and the frozen `electorate`; `castCheckVote` carries
 * `voteSeq` and `approve`; `expireCheckVote` is the session's timeout tick with no commandId.
 * Cell mutations reuse `asCommand`.
 */
function asVoteCommand(w: JsonObject): VoteCommand {
  if (w.type === "checkPuzzle") {
    const proposal: CheckProposal = {
      type: "checkPuzzle",
      commandId: w.commandId as string,
      by: w.by as string,
      electorate: w.electorate as string[],
    };
    return proposal;
  }
  if (w.type === "castCheckVote") {
    const ballot: CastCheckVote = {
      type: "castCheckVote",
      commandId: w.commandId as string,
      by: w.by as string,
      voteSeq: w.voteSeq as number,
      approve: w.approve as boolean,
    };
    return ballot;
  }
  if (w.type === "expireCheckVote") {
    const tick: ExpireCheckVote = { type: "expireCheckVote" };
    return tick;
  }
  return asCommand(w) as Command;
}

/** Serialize a board state to the `then.state` JSON shape (cells as a sparse map). */
function serializeState(state: BoardState): JsonObject {
  const cells: JsonObject = {};
  for (const [index, cell] of state.cells)
    // `p` is always serialized, absent read as false, so an ink assertion (`"p": false`)
    // compares against a real value and a pencil assertion cannot pass on a dropped flag.
    // `h` likewise, absent read as null ("Hand encoding").
    cells[String(index)] = {
      v: cell.v,
      by: cell.by,
      p: cell.p === true,
      h: cell.h ?? null,
    };
  return {
    status: state.status,
    seq: state.seq,
    filledCount: state.filledCount,
    firstFillAt: state.firstFillAt,
    cells,
    // Always emitted, ascending (PROTOCOL §10); cases predating the check leave both
    // unasserted per the assertion rule.
    checkedWrong: [...state.checkedWrong].sort((a, b) => a - b),
    checkCount: state.checkCount,
    // The open vote (PROTOCOL §10, D32) in the documented `{openedSeq, by, electorate,
    // approvals, rejections}` shape, or null. The engine's internal `commandId` is omitted:
    // the vectors never assert it (the assertion rule).
    checkVote:
      state.checkVote === undefined || state.checkVote === null
        ? null
        : {
            openedSeq: state.checkVote.openedSeq,
            by: state.checkVote.by,
            electorate: state.checkVote.electorate,
            approvals: state.checkVote.approvals,
            rejections: state.checkVote.rejections,
          },
  };
}

/**
 * An emitted event in the vectors' comparison shape: a `cellSet` always carries `pencil`,
 * absent read as false (vectors/README.md, "Pencil encoding"), so `"pencil": false` asserts
 * ink against a real value, and `hand`, absent read as null ("Hand encoding"). Every other event passes through unchanged.
 */
function serializeEvent(event: { readonly type: string }): unknown {
  if (event.type !== "cellSet") return event;
  const cellSet = event as CellSet;
  return {
    ...cellSet,
    pencil: cellSet.pencil === true,
    hand: cellSet.hand ?? null,
  };
}

/**
 * The assertion rule (vectors/README.md): an expected object constrains exactly the
 * fields it lists; an absent field is unasserted. Arrays match in length and order,
 * each element under the same rule.
 */
function expectMatch(actual: unknown, expected: unknown, path: string): void {
  if (expected === null || typeof expected !== "object") {
    expect(actual, path).toBe(expected);
    return;
  }
  if (Array.isArray(expected)) {
    expect(Array.isArray(actual), `${path}: expected an array`).toBe(true);
    const arr = actual as unknown[];
    expect(arr.length, `${path}: array length`).toBe(expected.length);
    expected.forEach((element, i) =>
      expectMatch(arr[i], element, `${path}[${i}]`),
    );
    return;
  }
  expect(isObject(actual), `${path}: expected an object`).toBe(true);
  const obj = actual as JsonObject;
  for (const [key, value] of Object.entries(expected as JsonObject))
    expectMatch(obj[key], value, `${path}.${key}`);
}

/**
 * Reducer runner: apply each command in `when` in mailbox order, threading state and
 * accumulating events (INV-2). A rejection carries the PROTOCOL §11 code; the sequence
 * has at most one, since every rejection case is a single command (vectors/README.md).
 */
function runReducer(c: JsonObject): void {
  let state = buildBoardState(c.given as JsonObject);
  const events: unknown[] = [];
  let error: string | undefined;
  for (const w of c.when as JsonObject[]) {
    const command = asCommand(w);
    if (command.type === "checkPuzzle")
      throw new Error(
        "checkPuzzle belongs to the check family; the reducer never sees it (PROTOCOL §10)",
      );
    const result = reduce(state, command);
    state = result.state;
    for (const e of result.events) events.push(serializeEvent(e));
    if (result.error !== undefined) error = result.error;
  }
  const then = c.then as JsonObject;
  expectMatch(events, then.events, "then.events");
  expectMatch(serializeState(state), then.state, "then.state");
  if ("error" in then) expect(error, "then.error").toBe(then.error);
}

/** The set of filled cell indices from a navigation case's `given.fills`. */
function buildFilled(given: JsonObject): Set<number> {
  const fills = given.fills as Record<string, string> | undefined;
  if (fills === undefined) return new Set();
  return new Set(Object.keys(fills).map(Number));
}

/** `when.prefs` over the engine defaults: an absent key keeps its default (vectors/README.md). */
function buildPrefs(prefs: JsonObject | undefined): NavigationPrefs {
  const d = DEFAULT_NAVIGATION_PREFS;
  if (prefs === undefined) return d;
  const endOfWord =
    prefs.endOfWord === undefined
      ? d.endOfWord
      : prefs.endOfWord === "nextClue"
        ? "next-clue"
        : "first-blank";
  return {
    skipFilledInWord:
      (prefs.skipFilledInWord as boolean | undefined) ?? d.skipFilledInWord,
    endOfWord,
    backspaceIntoPreviousWord:
      (prefs.backspaceIntoPreviousWord as boolean | undefined) ??
      d.backspaceIntoPreviousWord,
    space:
      prefs.space === undefined
        ? d.space
        : prefs.space === "switchDirection"
          ? "switch-direction"
          : "clear-and-advance",
    skipFinishedClues:
      (prefs.skipFinishedClues as boolean | undefined) ?? d.skipFinishedClues,
  };
}

/**
 * Navigation runner: dispatch on `when.op` (absent means `advance`, the seed's
 * single-cell getNextCell). Each op fixes its own `when` inputs and `then` outputs
 * (vectors/README.md). `then.direction` is required for `tab` and `space` and asserted for
 * `typing` and `backspace` when a case lists it, since a pref can send any of them across axes.
 */
function runNavigation(c: JsonObject): void {
  const grid = buildGrid(c.given as JsonObject);
  const w = c.when as JsonObject;
  const then = c.then as JsonObject;
  const op = (w.op as string | undefined) ?? "advance";
  const direction = w.direction as Direction;
  const from = w.from as number;

  switch (op) {
    case "advance": {
      const cell = getNextCell(
        grid,
        direction,
        from,
        w.toward as Toward,
        w.canEscapeWord as boolean | undefined,
      );
      expect(cell, "then.cell").toBe(then.cell);
      break;
    }
    case "wordBounds": {
      const bounds = wordBounds(grid, direction, from);
      expect(bounds.start, "then.start").toBe(then.start);
      expect(bounds.end, "then.end").toBe(then.end);
      break;
    }
    case "tab": {
      const result = tabTarget(
        grid,
        direction,
        from,
        w.toward as Toward,
        buildFilled(c.given as JsonObject),
        buildPrefs(w.prefs as JsonObject | undefined),
      );
      expect(result.cell, "then.cell").toBe(then.cell);
      expect(result.direction, "then.direction").toBe(then.direction);
      break;
    }
    case "typing": {
      const result = typingAdvance(
        grid,
        direction,
        from,
        buildFilled(c.given as JsonObject),
        (w.hadLetter as boolean | undefined) ?? false,
        buildPrefs(w.prefs as JsonObject | undefined),
      );
      expect(result.cell, "then.cell").toBe(then.cell);
      if (then.direction !== undefined)
        expect(result.direction, "then.direction").toBe(then.direction);
      break;
    }
    case "backspace": {
      const result = backspaceTarget(
        grid,
        direction,
        from,
        buildFilled(c.given as JsonObject),
        buildPrefs(w.prefs as JsonObject | undefined),
      );
      expect(result.cell, "then.cell").toBe(then.cell);
      if (then.direction !== undefined)
        expect(result.direction, "then.direction").toBe(then.direction);
      break;
    }
    case "space": {
      const result = spaceTarget(
        grid,
        direction,
        from,
        buildPrefs(w.prefs as JsonObject | undefined),
      );
      expect(result.cell, "then.cell").toBe(then.cell);
      expect(result.direction, "then.direction").toBe(then.direction);
      expect(result.clear, "then.clear").toBe(then.clear);
      break;
    }
    default:
      throw new Error(`unknown navigation op "${op}"`);
  }
}

/**
 * Numbering runner: number the pattern and assert all of it. `then.numbers` is complete: a
 * square it does not list has no number (vectors/README.md). `entryAt` is held to the same
 * lists, so a square's entry can never disagree with them.
 */
function runNumbering(c: JsonObject): void {
  const given = c.given as JsonObject;
  const pattern: Pattern = {
    ...buildGrid(given),
    voids: new Set((given.voids as number[] | undefined) ?? []),
    bars: new Map(
      Object.entries(
        (given.bars as Record<string, 1 | 2 | 3> | undefined) ?? {},
      ).map(([square, sides]) => [Number(square), sides]),
    ),
  };
  const structure = numberGrid(pattern);
  const then = c.then as JsonObject;
  expect(
    Object.fromEntries(structure.numbers),
    "then.numbers is every number",
  ).toEqual(then.numbers);
  for (const direction of ["across", "down"] as const) {
    const entries = structure[direction];
    expect(
      entries.map(({ number, squares }) => ({ number, squares })),
      `then.${direction}`,
    ).toEqual(then[direction]);
    for (let square = 0; square < pattern.cols * pattern.rows; square += 1)
      expect(
        structure.entryAt(square, direction),
        `entryAt(${square}, ${direction})`,
      ).toBe(entries.find((e) => e.squares.includes(square)));
  }
}

/**
 * Comparator runner: every value in `accept` must pass and every value in `reject` must
 * fail for the case's `solution`. Casing is ASCII-only (INV-1); the Turkish dotted and
 * dotless i in the suite prove a locale-aware port cannot slip through.
 */
function runComparator(c: JsonObject): void {
  const solution = c.solution as string;
  for (const value of c.accept as string[])
    expect(matches(solution, value), `accept "${value}"`).toBe(true);
  for (const value of c.reject as string[])
    expect(matches(solution, value), `reject "${value}"`).toBe(false);
}

/** Build the cell-index to solution-string map from a completion case's `given`. */
function buildSolution(given: JsonObject): Solution {
  const solution = new Map<number, string>();
  for (const [index, value] of Object.entries(
    given.solution as Record<string, string>,
  ))
    solution.set(Number(index), value);
  return solution;
}

/**
 * Completion runner: apply each command in mailbox order through the two-phase driver,
 * accumulating the full sequenced stream. Concurrency collapses to this total order
 * (PROTOCOL §10), and the level-triggered check re-runs on same-count overwrites
 * (DESIGN §3). A rejected trailing command emits nothing (INV-4). The last error is
 * tracked like runReducer's so rejection cases assert their code. The check family used
 * this driver until Wave 15.1; since D32 it asserts the vote flow and runs through
 * `runCheck` below.
 */
function runCompletion(c: JsonObject): void {
  const given = c.given as JsonObject;
  const solution = buildSolution(given);
  let state = buildBoardState(given);
  const events: unknown[] = [];
  let error: string | undefined;
  for (const w of c.when as JsonObject[]) {
    const result = applyWithCompletion(state, asCommand(w), solution);
    state = result.state;
    for (const e of result.events) events.push(serializeEvent(e));
    if (result.error !== undefined) error = result.error;
  }
  const then = c.then as JsonObject;
  expectMatch(events, then.events, "then.events");
  expectMatch(serializeState(state), then.state, "then.state");
  if ("error" in then) expect(error, "then.error").toBe(then.error);
}

/**
 * Check runner (PROTOCOL §10, D32): apply each command through the vote driver in mailbox
 * order, threading state and accumulating the sequenced stream (checkVoteOpened /
 * checkVoteCast / checkVoteClosed / puzzleChecked plus cellSet and gameCompleted). A
 * proposal opens a vote, ballots resolve it, an expiry tick closes it, and a cell mutation
 * runs completion and cancellation. The last error is tracked so the vote gates
 * (VOTE_PENDING, NO_VOTE_OPEN, NOT_ELECTOR, ALREADY_VOTED, GRID_NOT_FULL, GAME_NOT_ONGOING)
 * assert their code, exactly as runReducer's does.
 */
function runCheck(c: JsonObject): void {
  const given = c.given as JsonObject;
  const solution = buildSolution(given);
  let state = buildBoardState(given);
  const events: unknown[] = [];
  let error: string | undefined;
  for (const w of c.when as JsonObject[]) {
    const result = applyWithVote(state, asVoteCommand(w), solution);
    state = result.state;
    for (const e of result.events) events.push(serializeEvent(e));
    if (result.error !== undefined) error = result.error;
  }
  const then = c.then as JsonObject;
  expectMatch(events, then.events, "then.events");
  expectMatch(serializeState(state), then.state, "then.state");
  if ("error" in then) expect(error, "then.error").toBe(then.error);
}

interface VectorFile {
  family: Family;
  cluster: string;
  cases: JsonObject[];
}

/**
 * Discovery is strict on purpose: an unknown family, a stray file, or a file that
 * is not a non-empty array of cases fails collection instead of being skipped
 * (vectors/README.md: skipping silently is forbidden).
 */
function discover(): VectorFile[] {
  const files: VectorFile[] = [];
  for (const entry of readdirSync(vectorsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory())
      throw new Error(
        `vectors/v1 must contain only family directories, found "${entry.name}"`,
      );
    const family = entry.name;
    if (!(FAMILIES as readonly string[]).includes(family))
      throw new Error(
        `unrecognized vector family "${family}"; update vectors/README.md and this runner`,
      );
    const familyDir = join(vectorsRoot, family);
    for (const file of readdirSync(familyDir, { withFileTypes: true })) {
      if (!file.isFile() || !file.name.endsWith(".json"))
        throw new Error(
          `vectors/v1/${family} must contain only .json files, found "${file.name}"`,
        );
      const raw: unknown = JSON.parse(
        readFileSync(join(familyDir, file.name), "utf8"),
      );
      if (!Array.isArray(raw) || raw.length === 0 || !raw.every(isObject))
        throw new Error(
          `vectors/v1/${family}/${file.name} must be a non-empty JSON array of case objects`,
        );
      files.push({
        family: family as Family,
        cluster: file.name.replace(/\.json$/, ""),
        cases: raw,
      });
    }
  }
  return files;
}

interface SkippedCluster {
  family: Family;
  /** The file basename without `.json`, the same `cluster` discovery reports. */
  cluster: string;
  reason: string;
}

interface Manifest {
  reason: string;
  families: Set<Family>;
  foreign: { reason: string; families: Set<Family> };
  /** Per-file skips keyed by `<family>/<file>.json` (vectors/README.md). */
  clusters: Map<string, SkippedCluster>;
}

/**
 * The optional per-cluster bucket: `[{ path: "<family>/<file>.json", reason }]`. A listed
 * cluster is discovered and shape-validated like any other, only its execution is skipped,
 * so a contract can land its vectors ahead of the ports that implement them.
 */
function parseClusterList(
  raw: unknown,
  skippedFamilies: readonly Family[],
): Map<string, SkippedCluster> {
  const clusters = new Map<string, SkippedCluster>();
  if (raw === undefined) return clusters;
  if (!Array.isArray(raw))
    throw new Error(
      "vectors.skip.json clusters must be an array of { path, reason }",
    );
  for (const e of raw) {
    const path = isObject(e) ? e.path : undefined;
    const match = isString(path)
      ? /^([a-z0-9-]+)\/([a-z0-9-]+)\.json$/.exec(path)
      : null;
    if (!isObject(e) || !isString(path) || match === null)
      throw new Error(
        `vectors.skip.json clusters entry ${JSON.stringify(e)}: path must be "<family>/<file>.json"`,
      );
    const [, family = "", cluster = ""] = match;
    if (!(FAMILIES as readonly string[]).includes(family))
      throw new Error(
        `vectors.skip.json clusters entry "${path}" names unknown family "${family}"`,
      );
    if (!isString(e.reason) || e.reason.length === 0)
      throw new Error(
        `vectors.skip.json clusters entry "${path}" needs a non-empty string \`reason\``,
      );
    if (clusters.has(path))
      throw new Error(
        `vectors.skip.json clusters entry "${path}" is listed twice`,
      );
    if (skippedFamilies.includes(family as Family))
      throw new Error(
        `vectors.skip.json clusters entry "${path}": family "${family}" is already skipped-until-engine; list one or the other`,
      );
    clusters.set(path, { family: family as Family, cluster, reason: e.reason });
  }
  return clusters;
}

function parseFamilyList(raw: unknown, where: string): Family[] {
  if (!Array.isArray(raw))
    throw new Error(`vectors.skip.json ${where} must be a string[]`);
  return raw.map((f) => {
    if (!isString(f) || !(FAMILIES as readonly string[]).includes(f))
      throw new Error(`vectors.skip.json lists unknown family "${String(f)}"`);
    return f as Family;
  });
}

function loadManifest(): Manifest {
  return parseManifest(JSON.parse(readFileSync(manifestPath, "utf8")));
}

function parseManifest(raw: unknown): Manifest {
  if (!isObject(raw) || !isString(raw.reason))
    throw new Error(
      "vectors.skip.json must be { reason, families, foreign: { reason, families } }",
    );
  const families = parseFamilyList(raw.families, "families");
  // `foreign` is optional; absent means no foreign families.
  let foreignReason = "";
  let foreignFamilies: Family[] = [];
  if (raw.foreign !== undefined) {
    if (!isObject(raw.foreign) || !isString(raw.foreign.reason))
      throw new Error(
        "vectors.skip.json `foreign` must be { reason: string, families: string[] }",
      );
    foreignReason = raw.foreign.reason;
    foreignFamilies = parseFamilyList(raw.foreign.families, "foreign.families");
  }
  const overlap = foreignFamilies.filter((f) => families.includes(f));
  if (overlap.length > 0)
    throw new Error(
      `vectors.skip.json family "${overlap[0]}" is both skipped-until-engine and foreign; a family is one or the other`,
    );
  return {
    reason: raw.reason,
    families: new Set(families),
    foreign: { reason: foreignReason, families: new Set(foreignFamilies) },
    clusters: parseClusterList(raw.clusters, families),
  };
}

function caseLabel(family: Family, c: JsonObject): string {
  if (family === "comparator") return `solution "${String(c.solution)}"`;
  return String(c.name);
}

function runCase(family: Family, c: JsonObject): void {
  const run = bindings[family];
  if (run === null)
    throw new Error(
      `no engine binding for vector family "${family}": it is foreign, its consumer is a client store, not packages/engine`,
    );
  run(c);
}

const files = discover();
const skip = loadManifest();
const discoveredFamilies = [...new Set(files.map((f) => f.family))];

describe("vector suite (INV-1: one shared suite drives every port)", () => {
  it("discovers the reducer and navigation families under vectors/v1 (INV-1)", () => {
    expect(discoveredFamilies).toContain("reducer");
    expect(discoveredFamilies).toContain("navigation");
  });

  it("discovers the client-store family and treats it as foreign, not engine-bound (INV-10)", () => {
    expect(discoveredFamilies).toContain("client-store");
    expect(skip.foreign.families.has("client-store")).toBe(true);
    // Foreign: never a skipped-until-engine family, never an engine binding. This is
    // the distinction the Wave 2.1a rebind relies on (PROTOCOL.md §13).
    expect(skip.families.has("client-store")).toBe(false);
    expect(bindings["client-store"]).toBe(null);
  });

  it("navigation/single-cell-advance encodes all 12 seed cases from PROTOCOL.md §13 (INV-1)", () => {
    const seed = files.find(
      (f) => f.family === "navigation" && f.cluster === "single-cell-advance",
    );
    expect(seed).toBeDefined();
    expect(seed?.cases).toHaveLength(12);
  });

  it("navigation shapes are closed: an unknown key in when, when.prefs, given, or then is a shape failure (INV-1)", () => {
    const base = {
      name: "closed",
      given: { cols: 5, rows: 4, blocks: [2, 6, 13] },
      when: { op: "typing", direction: "across", from: 15 },
      then: { cell: 16 },
    };
    expect(navigationShapeProblems(base)).toEqual([]);
    const withWhen = (extra: JsonObject) => ({
      ...base,
      when: { ...base.when, ...extra },
    });
    expect(navigationShapeProblems(withWhen({ hadLeter: true }))).toEqual([
      'when: unknown key "hadLeter"',
    ]);
    expect(
      navigationShapeProblems(withWhen({ prefs: { skipFiled: false } })),
    ).toEqual(['when.prefs: unknown key "skipFiled"']);
    expect(
      navigationShapeProblems(withWhen({ prefs: { endOfWord: "next-clue" } })),
    ).toEqual([
      'when.prefs.endOfWord: "firstBlank" or "nextClue" when present',
    ]);
    // hadLetter belongs to typing only; tab takes prefs (skipFinishedClues), advance never does.
    expect(
      navigationShapeProblems({
        ...base,
        when: {
          op: "backspace",
          direction: "across",
          from: 8,
          hadLetter: true,
        },
      }),
    ).toEqual(['when: unknown key "hadLetter"']);
    expect(
      navigationShapeProblems({
        ...base,
        when: {
          op: "tab",
          direction: "across",
          from: 8,
          toward: "forward",
          prefs: { skipFinishedClues: "no" },
        },
        then: { cell: 10, direction: "across" },
      }),
    ).toEqual(["when.prefs.skipFinishedClues: boolean when present"]);
    expect(
      navigationShapeProblems({
        ...base,
        when: {
          op: "advance",
          direction: "across",
          from: 8,
          toward: "forward",
          prefs: {},
        },
        then: { cell: 9 },
      }),
    ).toEqual(['when: unknown key "prefs"']);
    expect(
      navigationShapeProblems({ ...base, given: { ...base.given, fill: {} } }),
    ).toEqual(['given: unknown key "fill"']);
    expect(
      navigationShapeProblems({ ...base, then: { cell: 16, clears: true } }),
    ).toEqual(['then: unknown key "clears"']);
    // space pins cell, direction and clear; its pref is closed to the two named values.
    const space = {
      ...base,
      when: { op: "space", direction: "across", from: 8 },
      then: { cell: 8, direction: "down", clear: false },
    };
    expect(navigationShapeProblems(space)).toEqual([]);
    expect(
      navigationShapeProblems({
        ...space,
        then: { cell: 8, direction: "down" },
      }),
    ).toEqual(["then.clear: boolean required"]);
    expect(
      navigationShapeProblems({
        ...space,
        when: { ...space.when, prefs: { space: "switch-direction" } },
      }),
    ).toEqual([
      'when.prefs.space: "clearAndAdvance" or "switchDirection" when present',
    ]);
    expect(
      navigationShapeProblems({
        ...space,
        when: { ...space.when, hadLetter: true },
      }),
    ).toEqual(['when: unknown key "hadLetter"']);
  });

  for (const file of files) {
    it(`${file.family}/${file.cluster}: every case matches the vectors/README.md shape (INV-1)`, () => {
      for (const c of file.cases) {
        expect(
          shapeProblems[file.family](c),
          `${file.family}/${file.cluster}: ${caseLabel(file.family, c)}`,
        ).toEqual([]);
      }
    });
  }
});

describe("skip manifest clusters: a per-file skip, parsed strictly (vectors/README.md)", () => {
  const base = { reason: "r", families: [] as string[] };
  const entry = {
    path: "reducer/pencil.json",
    reason: "until the engine binds it",
  };

  it("absent `clusters` means no skipped clusters", () => {
    expect(parseManifest(base).clusters.size).toBe(0);
  });

  it("a listed cluster parses to its family/file path and reason", () => {
    const m = parseManifest({ ...base, clusters: [entry] });
    expect([...m.clusters.keys()]).toEqual(["reducer/pencil.json"]);
    expect(m.clusters.get("reducer/pencil.json")?.reason).toBe(entry.reason);
  });

  it("rejects a malformed entry, an unknown family, a missing reason, and a duplicate", () => {
    expect(() => parseManifest({ ...base, clusters: {} })).toThrow(
      /clusters must be an array/,
    );
    expect(() =>
      parseManifest({ ...base, clusters: [{ path: "reducer/pencil" }] }),
    ).toThrow(/<family>\/<file>\.json/);
    expect(() =>
      parseManifest({
        ...base,
        clusters: [{ path: "pencil/pencil.json", reason: "r" }],
      }),
    ).toThrow(/unknown family "pencil"/);
    expect(() =>
      parseManifest({ ...base, clusters: [{ path: entry.path }] }),
    ).toThrow(/non-empty string `reason`/);
    expect(() =>
      parseManifest({ ...base, clusters: [{ ...entry, reason: "" }] }),
    ).toThrow(/non-empty string `reason`/);
    expect(() => parseManifest({ ...base, clusters: [entry, entry] })).toThrow(
      /listed twice/,
    );
  });

  it("rejects a cluster whose whole family is already skipped-until-engine", () => {
    expect(() =>
      parseManifest({ ...base, families: ["reducer"], clusters: [entry] }),
    ).toThrow(/already skipped-until-engine/);
  });

  it("accepts a cluster in a foreign family (its consumer suite honours it)", () => {
    const m = parseManifest({
      ...base,
      foreign: { reason: "f", families: ["client-store"] },
      clusters: [{ path: "client-store/pencil.json", reason: "r" }],
    });
    expect(m.clusters.has("client-store/pencil.json")).toBe(true);
  });

  it("every listed cluster exists on disk", () => {
    const onDisk = new Set(files.map((f) => `${f.family}/${f.cluster}.json`));
    for (const path of skip.clusters.keys()) {
      expect(
        onDisk.has(path),
        `vectors.skip.json clusters lists "${path}" but vectors/v1/${path} does not exist; remove the dead entry`,
      ).toBe(true);
    }
  });
});

describe("skip manifest is checked, not trusted", () => {
  it("every skipped or foreign family has vector files on disk", () => {
    for (const family of [...skip.families, ...skip.foreign.families]) {
      expect(
        discoveredFamilies,
        `vectors.skip.json lists "${family}" but no vectors/v1/${family}/*.json exists; remove the dead entry`,
      ).toContain(family);
    }
  });

  it("every discovered family is bound to the engine, skipped until it binds, or foreign", () => {
    for (const family of discoveredFamilies) {
      expect(
        bindings[family] !== null ||
          skip.families.has(family) ||
          skip.foreign.families.has(family),
        `family "${family}" has no engine binding and no vectors.skip.json entry; its cases would fail`,
      ).toBe(true);
    }
  });

  it("a foreign family is never bound to the engine (its consumer is a client store)", () => {
    // Foreign families execute in apps/web + iOS, never here. This holds through the
    // Wave 2.1a rebind: that wave binds `families`, never `foreign.families`.
    for (const family of skip.foreign.families) {
      expect(
        bindings[family],
        `family "${family}" is foreign but has an engine binding; foreign families run in their own consumer's suite, not packages/engine`,
      ).toBe(null);
    }
  });

  it("each engine family is bound iff it is drained from the skip manifest (per-family rebind)", () => {
    // Replaces Wave 1.1's coarse "engine has exports while families are skipped"
    // guard, per its own instruction. That guard fired the moment packages/engine
    // exported anything; Wave 2.1a binds each family to an engine entry point and
    // drains it from vectors.skip.json. The invariant now is per family: a family the
    // engine implements is bound here and absent from the manifest; a family still
    // awaiting the engine is unbound and listed. Never both, never neither. This holds
    // at every intermediate commit as the families drain one at a time.
    for (const family of discoveredFamilies) {
      if (skip.foreign.families.has(family)) continue; // foreign: its own guards below
      const bound = bindings[family] !== null;
      const skipped = skip.families.has(family);
      expect(
        bound !== skipped,
        `family "${family}" must be bound-and-drained or unbound-and-skipped, not bound=${bound} skipped=${skipped}`,
      ).toBe(true);
    }
  });

  it("running a foreign family throws 'no engine binding', proving it is never engine-executed", () => {
    // Repointed from Wave 1.1's honest-failure guard. That guard proved a
    // skipped-until-engine family throws rather than silently passing; once Wave 2.1a
    // drained `families` to empty, that subject was gone (real executions now prove red
    // is real). The remaining never-bound family is the foreign one (client-store):
    // running it through runCase must still throw, since its consumer is a client
    // store, not packages/engine. This keeps the honest-failure invariant with a live
    // subject through the drain (PROTOCOL §13, vectors/README.md).
    const file = files.find((f) => skip.foreign.families.has(f.family));
    if (!file) return; // no foreign family present
    const first = file.cases[0];
    if (!first) throw new Error("discovery guarantees non-empty case arrays");
    expect(bindings[file.family]).toBe(null);
    expect(() => runCase(file.family, first)).toThrowError(/no engine binding/);
  });
});

describe("vector execution against packages/engine", () => {
  for (const file of files) {
    if (skip.foreign.families.has(file.family)) continue; // executed elsewhere; see below
    const skippedCluster = skip.clusters.get(
      `${file.family}/${file.cluster}.json`,
    );
    const label = skippedCluster
      ? `${file.family}/${file.cluster} [skipped cluster: ${skippedCluster.reason}]`
      : `${file.family}/${file.cluster}`;
    describe(label, () => {
      const run =
        skip.families.has(file.family) || skippedCluster !== undefined
          ? it.skip
          : it;
      for (const c of file.cases) {
        run(caseLabel(file.family, c), () => {
          runCase(file.family, c);
        });
      }
    });
  }
});

// Foreign families are shape-validated above but never executed here: their consumer
// is a client store (apps/web, then iOS), not packages/engine (PROTOCOL.md §13,
// vectors/README.md). Listing them as explicit skips keeps them visible in the vitest
// summary instead of silently absent.
describe("foreign vector families (executed by their consumer's suite, shape-only here)", () => {
  for (const file of files) {
    if (!skip.foreign.families.has(file.family)) continue;
    describe(`${file.family}/${file.cluster} [foreign: apps/web + iOS store]`, () => {
      for (const c of file.cases) {
        it.skip(caseLabel(file.family, c), () => {
          runCase(file.family, c);
        });
      }
    });
  }
});
