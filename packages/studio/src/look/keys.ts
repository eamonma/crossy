// What a board of a look can say, one key at a time (LookBoard), and what a value under each key may be.
import { WAYS } from "@crossy/protocol/boards";
import type { Colors, Part } from "@crossy/protocol/boards";
import { LIMITS } from "../letters";
import type {
  LitLetters,
  Look,
  LookValue,
  StudioDocument,
} from "@crossy/protocol/studio";

export type Own = Readonly<Record<string, LookValue>>;

/** Whose the keys are that are of the whole board. No thing can have this id. */
export const BOARD = "board";
export const keyOf = (thing: string, property: string): string =>
  `${thing}/${property}`;
/** `river/state` is of `river`. */
export const ofKey = (key: string): string => key.slice(0, key.indexOf("/"));
export const propertyOf = (key: string): string =>
  key.slice(key.indexOf("/") + 1);
/** Every key that starts with this is about it: a thing, or one thing about a thing. */
export const isOf = (key: string, of: string): boolean =>
  key === of || key.startsWith(`${of}/`);

// ---- One colored square

/** What a square was when it was colored. Made the other, it is not that square any more. */
export type Ground = "open" | "black";
export interface ColoredSquare {
  readonly on: Ground;
  readonly row: number;
  readonly col: number;
}
const SQUARE = /^(open|black)\/(\d+)\/(\d+)$/;
export function squareOfKey(key: string): ColoredSquare | null {
  const [, on, row, col] = SQUARE.exec(propertyOf(key)) ?? [];
  return on === undefined
    ? null
    : { on: on as Ground, row: Number(row), col: Number(col) };
}
type Grid = StudioDocument["grid"];
export const groundOf = ({ squares }: Grid, cell: number): Ground =>
  squares[cell]?.kind === "open" ? "open" : "black";
/** The key of one square of a thing that colors squares. */
export const squareKey = (thing: string, grid: Grid, cell: number): string =>
  keyOf(thing, `${groundOf(grid, cell)}/${placeIn(grid, cell)}`);

/** A square by its row and column, which stay when columns are added. */
export const placeIn = ({ cols }: Grid, cell: number): string =>
  `${Math.floor(cell / cols)}/${cell % cols}`;
/** The square at a place, if the grid has one there of that kind. */
export function cellAt(
  grid: Grid,
  { on, row, col }: ColoredSquare,
): number | null {
  const cell = row * grid.cols + col;
  return row < grid.rows && col < grid.cols && groundOf(grid, cell) === on
    ? cell
    : null;
}
export const litCellAt = (grid: Grid, place: string): number | null => {
  const [row, col] = place.split("/").map(Number) as [number, number];
  return cellAt(grid, { on: "open", row, col });
};

// ---- What may be said

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown, low: number, high: number): boolean =>
  typeof value === "number" && value >= low && value <= high;
export const isShare = (value: unknown): value is number =>
  isNumber(value, 0, 1);
const HEX = /^#[0-9a-f]{6}$/i;
const isHex = (value: unknown): boolean =>
  typeof value === "string" && HEX.test(value);
export const isId = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= LIMITS.id &&
  /^[A-Za-z0-9_-]+$/.test(value);
/** A drawing, a look, its colors or a way of coming. One that nobody here knows yet is kept, and not drawn. */
export const isName = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z][a-z0-9-]{0,39}$/i.test(value);

export const COLORS_MAX = 64;
const isColors = (value: unknown): value is Colors => {
  if (!isObject(value)) return false;
  const { day, night } = value;
  return (
    Array.isArray(day) &&
    Array.isArray(night) &&
    day.length === night.length &&
    day.length <= COLORS_MAX &&
    [...day, ...night].every(isHex)
  );
};
/** PROTOCOL.md section 12: within 25 of the grid's corner, and no side over 75. */
const isFrame = (value: unknown): boolean =>
  isObject(value) &&
  isNumber(value["x"], -25, 25) &&
  isNumber(value["y"], -25, 25) &&
  [value["w"], value["h"]].every((side) => isNumber(side, 0, 75) && side !== 0);
export const isPart = (value: unknown): value is Part =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every(isShare) &&
  (value[0] as number) <= (value[1] as number);

/** As long as a line under a board can be read. */
export const LINE_MAX = 60;
const PLACE = /^\d{1,2}\/\d{1,2}$/;
const isLit = (value: unknown): value is LitLetters | null => {
  if (value === null) return true;
  if (!isObject(value)) return false;
  const { line, squares, upTo } = value;
  if (upTo !== undefined && !(Number.isInteger(upTo) && (upTo as number) >= 0))
    return false;
  return line === undefined
    ? Array.isArray(squares) &&
        squares.length > 0 &&
        new Set(squares).size === squares.length &&
        squares.every((one) => typeof one === "string" && PLACE.test(one))
    : squares === undefined &&
        typeof line === "string" &&
        line.trim() !== "" &&
        line.length <= LINE_MAX;
};

const VALUES: Readonly<Record<string, (value: unknown) => boolean>> = {
  shown: isShare,
  state: isShare,
  strength: isShare,
  // Null is the usual ones, and where it lies by itself.
  colors: (value) => value === null || isName(value) || isColors(value),
  frame: (value) => value === null || isFrame(value),
};
const BOARD_VALUES: typeof VALUES = {
  dark: isShare,
  hidden: (value) => typeof value === "boolean",
  lit: isLit,
};
/** A property that nobody here knows is kept as it is. */
export function isOwnValue(key: string, value: unknown): boolean {
  if (squareOfKey(key) !== null) return value === null || isHex(value);
  const known = ofKey(key) === BOARD ? BOARD_VALUES : VALUES;
  const property = propertyOf(key);
  return !Object.hasOwn(known, property) || known[property]!(value);
}
export function isComesValue(key: string, value: unknown): boolean {
  const property = key.slice(key.lastIndexOf("/") + 1);
  return property === "way"
    ? (WAYS as readonly unknown[]).includes(value) || isName(value)
    : (property !== "when" && property !== "moves") || isPart(value);
}

// ---- A look of nothing

/** The ids of the two boards every look has, the same on every device. */
export const SOLVING = "solving";
export const SOLVED = "solved";
/** Two boards with nothing on them. */
export const BARE: Look = {
  things: [],
  boards: [{ id: SOLVING }, { id: SOLVED }],
};
const isEmpty = (value: object | undefined): boolean =>
  value === undefined || Object.keys(value).length === 0;
/** It says nothing, so the puzzle is a plain one. */
export const isBare = ({ things, boards, wears }: Look): boolean =>
  wears === undefined &&
  things.length === 0 &&
  boards.length === 2 &&
  boards.every(
    ({ ms, hold, own, comes }) =>
      ms === undefined && hold === undefined && isEmpty(own) && isEmpty(comes),
  );
