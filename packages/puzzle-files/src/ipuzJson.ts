// Reading JSON that may be anything, for the ipuz readers: any field may be missing or of any type.
import { refusal } from "./file";
import type { FileRefusal } from "./file";

export type Json = Record<string, unknown>;

/** What a refusal is on its way out of the readers below. */
export class Refused {
  constructor(readonly said: FileRefusal) {}
}
export const refuse = (...why: Parameters<typeof refusal>): never => {
  // Caught in readIpuz, and nowhere else.
  throw new Refused(refusal(...why));
};

export const isObject = (x: unknown): x is Json =>
  typeof x === "object" && x !== null && !Array.isArray(x);
export const isPositiveInt = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x > 0;
export const asText = (x: unknown): string => (typeof x === "string" ? x : "");

/** A row-major grid read out of rows, or null when it is not one of this size. */
export function readGrid(
  value: unknown,
  rows: number,
  cols: number,
): unknown[] | null {
  if (!Array.isArray(value) || value.length !== rows) return null;
  const cells: unknown[] = [];
  for (const row of value as unknown[]) {
    if (!Array.isArray(row) || row.length !== cols) return null;
    for (const cell of row as unknown[]) cells.push(cell);
  }
  return cells;
}

/** The text of a label, a mark or a letter, which may be a number. */
export const labelOf = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

export const isSet = (value: unknown): boolean =>
  value !== undefined &&
  value !== null &&
  value !== false &&
  value !== "" &&
  !(isObject(value) && Object.keys(value).length === 0);

/** The fields that say something and are not among these. */
export const others = (fields: Json, held: readonly string[]): Json =>
  Object.fromEntries(
    Object.entries(fields).filter(
      // Assigned to an object, a field of this name would be something else.
      ([name, value]) =>
        !held.includes(name) && name !== "__proto__" && isSet(value),
    ),
  );
