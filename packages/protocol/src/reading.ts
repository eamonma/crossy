// Reading a body by hand, as codec.ts does, so a port can mirror a reader without a schema library. A
// reader throws Unreadable inside and is caught at its edge, so each says only what it wants.
import type { Mask } from "./puzzle";

export type Fields = Readonly<Record<string, unknown>>;

export class Unreadable extends Error {}

export function attempt<T>(read: () => T): T | null {
  try {
    return read();
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}

export function fields(value: unknown): Fields {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Fields;
  }
  throw new Unreadable();
}

export function check<T>(value: unknown, is: (v: unknown) => v is T): T {
  if (is(value)) return value;
  throw new Unreadable();
}

export const isText = (v: unknown): v is string => typeof v === "string";
export const isFlag = (v: unknown): v is boolean => typeof v === "boolean";
export const isCount = (v: unknown): v is number =>
  Number.isInteger(v) && Number(v) >= 0;
export const isSeconds = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;
export const isTime = (v: unknown): v is string =>
  isText(v) && !Number.isNaN(Date.parse(v));
export const isTexts = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(isText);
export const orNull =
  <T>(is: (v: unknown) => v is T) =>
  (v: unknown): v is T | null =>
    v === null || is(v);

/** Every row that reads. */
export function rows<T>(value: unknown, read: (row: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Unreadable();
  return value.flatMap((row: unknown) => {
    const one = attempt(() => read(row));
    return one === null ? [] : [one];
  });
}

/** The black squares, and nothing else: any other character is not a mask (INV-6). */
export function mask(value: unknown, rowCount: number, cols: number): Mask {
  const lines = check(value, isTexts);
  const fits =
    lines.length === rowCount &&
    lines.every((line) => line.length === cols && /^[#.]*$/.test(line));
  if (!fits) throw new Unreadable();
  return lines;
}

export const optional =
  <T>(is: (v: unknown) => v is T) =>
  (v: unknown): v is T | undefined =>
    v === undefined || is(v);
