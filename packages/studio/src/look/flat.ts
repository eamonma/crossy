// What a board of a look has, its own and what holds from the boards before it, as one flat set of keys.
import type { Colors } from "@crossy/protocol/boards";
import type {
  LitLetters,
  Look,
  LookThing,
  LookValue,
} from "@crossy/protocol/studio";
import { same as alike } from "../canonical";
import { BOARD, keyOf, ofKey, propertyOf, squareOfKey } from "./keys";
import type { Own } from "./keys";

/** What each thing is where nothing was ever said of it. */
const PLAIN: Readonly<Record<string, LookValue>> = {
  shown: 0,
  state: 0,
  strength: 1,
  colors: null,
  frame: null,
};
const PLAIN_BOARD: typeof PLAIN = { dark: 0, hidden: false, lit: null };
const plainOf = (key: string): LookValue =>
  (ofKey(key) === BOARD ? PLAIN_BOARD : PLAIN)[propertyOf(key)] ?? null;

export const read = <T extends LookValue>(flat: Own, key: string): T =>
  (flat[key] === undefined ? plainOf(key) : flat[key]) as T;
/** One thing about one thing. */
export const readOf = <T extends LookValue>(
  flat: Own,
  thing: string,
  property: string,
): T => read<T>(flat, keyOf(thing, property));
export const litOf = (flat: Own): LitLetters | null =>
  readOf(flat, BOARD, "lit");

export const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
export const equal = (a: LookValue, b: LookValue): boolean =>
  typeof a === "number" && typeof b === "number" ? near(a, b) : alike(a, b);

export const isThere = (flat: Own, thing: string): boolean =>
  readOf<number>(flat, thing, "shown") > 0;
/** All that is so on a board. */
export const flatOf = ({ boards }: Look, k: number): Own =>
  Object.assign({}, ...boards.slice(0, k + 1).map(({ own }) => own)) as Own;
/** What is on a board, the lowest first. */
export const thingsOn = (look: Look, flat: Own): readonly LookThing[] =>
  look.things.filter(({ id }) => isThere(flat, id));

/** The keys of two boards that differ. */
export const keysApart = (a: Own, b: Own): readonly string[] =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (key) => !equal(read(a, key), read(b, key)),
  );
/** Whether two boards look the same. What is on neither has no look. */
export const looksSame = (a: Own, b: Own): boolean =>
  keysApart(a, b).every((key) => {
    const of = ofKey(key);
    return of !== BOARD && !isThere(a, of) && !isThere(b, of);
  });

/** The squares a thing colors on a board, by key. */
export const squaresOf = (
  flat: Own,
  thing: string,
): readonly (readonly [key: string, color: string])[] =>
  Object.entries(flat).flatMap(([key, value]) =>
    ofKey(key) === thing &&
    squareOfKey(key) !== null &&
    typeof value === "string"
      ? [[key, value] as const]
      : [],
  );
export const isColors = (value: LookValue): value is Colors =>
  typeof value === "object" && value !== null && "day" in value;
