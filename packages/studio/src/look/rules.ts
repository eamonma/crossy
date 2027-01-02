// Whether a look is sound (check D11 of ARCHITECTURE.md, section 8), and a look kept in one form and in step with its
// grid. What is not sound would be refused by nobody else until it is published.
import type { Look, LookBoard, StudioDocument } from "@crossy/protocol/studio";
import { same } from "../canonical";
import { LIMITS } from "../letters";
import {
  BOARD,
  cellAt,
  isBare,
  isComesValue,
  isId,
  isName,
  isOwnValue,
  litCellAt,
  ofKey,
  squareOfKey,
} from "./keys";
import { PATTERN } from "./kit";
import { isPattern } from "./patternRules";

/** As many as a room plays (PROTOCOL.md section 12, "A strip of boards"). */
export const MOST = { boards: 6, things: 20, ms: 15_000 } as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
/** A key that is there, and is the board's and no thing's. */
const isOwnOf = (own: unknown, key: unknown): boolean =>
  typeof key === "string" &&
  ofKey(key) === BOARD &&
  isObject(own) &&
  Object.hasOwn(own, key);
const isTime = (value: unknown): boolean =>
  value === undefined ||
  (typeof value === "number" && value >= 0 && value <= MOST.ms);

/** The address of each part that is not sound. */
export function brokenIn(look: unknown): string[] {
  if (
    !isObject(look) ||
    !Array.isArray(look["things"]) ||
    look["things"].length > MOST.things ||
    (look["wears"] !== undefined && !isName(look["wears"]))
  )
    return ["look"];
  const broken: string[] = [];
  const things = new Set<string>();
  for (const thing of look["things"] as unknown[]) {
    const {
      id,
      drawn,
      pattern,
      name,
      look: came,
    } = isObject(thing) ? thing : {};
    if (!isId(id)) {
      broken.push("look/things");
      continue;
    }
    if (
      id === BOARD ||
      things.has(id) ||
      !isName(drawn) ||
      (drawn === PATTERN ? !isPattern(pattern) : pattern !== undefined) ||
      (came !== undefined && came !== true) ||
      (name !== undefined &&
        !(typeof name === "string" && name.length <= LIMITS.line))
    )
      broken.push(`look/thing/${id}`);
    things.add(id);
  }

  const boards: unknown = look["boards"];
  if (
    !Array.isArray(boards) ||
    boards.length < 2 ||
    boards.length > MOST.boards
  )
    return [...broken, "look/boards"];
  const ids = new Set<string>();
  for (const board of boards as unknown[]) {
    const {
      id,
      ms,
      hold,
      own = {},
      comes = {},
      came = [],
    } = isObject(board) ? board : {};
    if (!isId(id)) {
      broken.push("look/boards");
      continue;
    }
    const at = `look/board/${id}`;
    if (
      ids.has(id) ||
      !isTime(ms) ||
      !isTime(hold) ||
      !isObject(own) ||
      !isObject(comes) ||
      !(Array.isArray(came) && came.every((key) => isOwnOf(own, key)))
    )
      broken.push(at);
    ids.add(id);
    for (const [part, said, isSound] of [
      ["own", own, isOwnValue],
      ["comes", comes, isComesValue],
    ] as const)
      for (const [key, value] of Object.entries(isObject(said) ? said : {}))
        if (
          !(ofKey(key) === BOARD || things.has(ofKey(key))) ||
          !isSound(key, value)
        )
          broken.push(`${at}/${part}/${key}`);
  }
  return broken;
}

/** The look a document keeps for this one: null for one that says nothing, or that is not sound. */
export function kept(look: Look): Look | null {
  if (brokenIn(look).length > 0 || isBare(look)) return null;
  const boards = look.boards.map((board): LookBoard => {
    const next = { ...board };
    for (const part of ["own", "comes"] as const)
      if (next[part] !== undefined && Object.keys(next[part]).length === 0)
        delete next[part];
    return next;
  });
  return { ...look, boards };
}

type Grid = StudioDocument["grid"];
/** A board without the squares that are gone, or are not what they were when they were colored. */
function onGrid(board: LookBoard, grid: Grid): LookBoard {
  const { own } = board;
  if (own === undefined) return board;
  let changed = false;
  const left = Object.entries(own).flatMap(([key, value]) => {
    const square = squareOfKey(key);
    if (square !== null && cellAt(grid, square) === null) {
      changed = true;
      return [];
    }
    if (key !== `${BOARD}/lit`) return [[key, value] as const];
    const lit = value as { squares?: string[] } | null;
    if (lit?.squares === undefined) return [[key, value] as const];
    const squares = lit.squares.filter((at) => litCellAt(grid, at) !== null);
    if (squares.length === lit.squares.length) return [[key, value] as const];
    changed = true;
    return squares.length === 0
      ? []
      : [[key, { ...lit, squares } as typeof value] as const];
  });
  return changed
    ? {
        ...withoutOwn(board),
        ...(left.length > 0 && { own: Object.fromEntries(left) }),
      }
    : board;
}
function withoutOwn(board: LookBoard): LookBoard {
  const copy = { ...board };
  delete copy.own;
  return copy;
}

/** The document with its look in step with its grid. The same document when it was. */
export function withLookOnGrid(document: StudioDocument): StudioDocument {
  const { look, grid } = document;
  if (look === undefined) return document;
  const boards = look.boards.map((board) => onGrid(board, grid));
  return boards.every((board, i) => board === look.boards[i])
    ? document
    : { ...document, look: { ...look, boards } };
}

/** The document in another look, or in none. */
export function withLook(
  document: StudioDocument,
  look: Look | null,
): StudioDocument {
  const next = look === null ? null : kept(look);
  if (next === null) {
    // A look that is not sound is not taken, and one that says nothing takes off the one there was.
    if (look !== null && !isBare(look)) return document;
    if (document.look === undefined) return document;
    const copy = { ...document };
    delete copy.look;
    return copy;
  }
  const on = withLookOnGrid({ ...document, look: next });
  return same(on.look, document.look) ? document : on;
}
