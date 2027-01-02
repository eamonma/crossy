// Whether a pattern is sound (check D11 of ARCHITECTURE.md, section 8). A shape that nobody here knows is a newer
// version's: it is kept and not drawn, as a drawing with an unknown name is.
import { SIDE, hasItsNumbers } from "@crossy/boards/looks";
import { WAYS } from "@crossy/protocol/boards";
import type { PatternMark } from "@crossy/protocol/studio";
import { LIMITS } from "../letters";
import { COLORS_MAX, isId, isName } from "./keys";

/** The most one pattern holds. A mark is drawn again on every square. */
export const PATTERN_MOST = {
  parts: 12,
  marks: 40,
  edges: 4,
  numbers: 24,
  grow: 6,
} as const;
/** How far outside its square a mark may be, in its units. */
const PAST = SIDE;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isWithin = (value: unknown, low: number, high: number): boolean =>
  typeof value === "number" && value >= low && value <= high;
const isColor = (value: unknown): boolean =>
  Number.isInteger(value) && isWithin(value, 0, COLORS_MAX - 1);
const isOr = (value: unknown, sound: (value: unknown) => boolean): boolean =>
  value === undefined || sound(value);

function isThen(value: unknown): boolean {
  if (!isObject(value)) return false;
  const { turn, move, grow, color } = value;
  return (
    isOr(turn, (v) => isWithin(v, -720, 720)) &&
    isOr(
      move,
      (v) =>
        Array.isArray(v) &&
        v.length === 2 &&
        v.every((by) => isWithin(by, -2 * SIDE, 2 * SIDE)),
    ) &&
    isOr(grow, (v) => isWithin(v, 0, PATTERN_MOST.grow)) &&
    isOr(color, isColor)
  );
}
function isMark(value: unknown, side: number): boolean {
  if (!isObject(value)) return false;
  const { shape, color, n, some, then, later } = value;
  if (
    !isName(shape) ||
    !isColor(color) ||
    !Array.isArray(n) ||
    n.length > PATTERN_MOST.numbers ||
    !isOr(some, (v) => isWithin(v, 0.001, 0.999)) ||
    !isOr(then, isThen) ||
    !isOr(later, (v) => v === true)
  )
    return false;
  const mark = value as unknown as PatternMark;
  // Angles are the last two of a slice's and of an arc's.
  const places = n.slice(
    0,
    shape === "dot" ? 3 : shape === "ring" ? 4 : n.length,
  );
  return (
    n.every((v) => isWithin(v, -720, 720)) &&
    hasItsNumbers(mark) !== false &&
    (hasItsNumbers(mark) === null ||
      places.every((v) => isWithin(v, -PAST, side + PAST)))
  );
}
const isEdge = (value: unknown): boolean =>
  isObject(value) &&
  isColor(value["color"]) &&
  isWithin(value["at"], 0, SIDE / 2) &&
  isWithin(value["width"], 0.1, SIDE / 2);

export function isPattern(value: unknown): boolean {
  if (!isObject(value)) return false;
  const { over, size, round, from, parts } = value;
  if (
    !isOr(over, (v) => v === "open") ||
    !isOr(size, (v) => v === 2) ||
    !isOr(round, (v) => isWithin(v, 0, SIDE / 2)) ||
    !isOr(from, (v) => (WAYS as readonly unknown[]).includes(v)) ||
    !Array.isArray(parts) ||
    parts.length > PATTERN_MOST.parts
  )
    return false;
  const side = size === 2 ? 2 * SIDE : SIDE;
  const ids = new Set<unknown>();
  for (const part of parts as unknown[]) {
    if (!isObject(part) || !isId(part["id"]) || ids.has(part["id"]))
      return false;
    ids.add(part["id"]);
    const marksOn = (key: string, side: number): boolean =>
      isOr(
        part[key],
        (all) =>
          Array.isArray(all) &&
          all.length <= PATTERN_MOST.marks &&
          all.every((mark) => isMark(mark, side)),
      );
    if (
      !isOr(
        part["name"],
        (v) => typeof v === "string" && v.length <= LIMITS.line,
      ) ||
      !marksOn("every", side) ||
      !["alone", "side", "corner"].every((key) => marksOn(key, SIDE)) ||
      !isOr(
        part["edge"],
        (all) =>
          Array.isArray(all) &&
          all.length <= PATTERN_MOST.edges &&
          all.every(isEdge),
      )
    )
      return false;
  }
  return true;
}
