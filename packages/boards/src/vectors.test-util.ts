// What the vectors' README says of how a case is read.
import { readFileSync } from "node:fs";
import { expect } from "vitest";

export interface Case<Given, Then> {
  readonly name: string;
  readonly given: Given;
  readonly then: Then;
}
export const casesOf = <G, T>(name: string): readonly Case<G, T>[] =>
  JSON.parse(
    readFileSync(
      new URL(`../../../vectors/boards/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as readonly Case<G, T>[];

const COLOR = /^#[0-9a-f]{6}$/i;
const PATH = /^M[-\d]/;
const channels = (hex: string): readonly number[] =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const numbers = (path: string): readonly number[] =>
  (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const letters = (path: string): string => path.replace(/[^A-Z]/g, "");

/** An object constrains what it lists, null is also what is not there, and numbers are near enough. */
export function expectLike(
  actual: unknown,
  wanted: unknown,
  near = 0.001,
  at = "it",
): void {
  const close = (a: unknown, b: number, by: number, where: string): void => {
    expect(typeof a, where).toBe("number");
    // A hair more, for how a decimal is held.
    expect(
      Math.abs((a as number) - b),
      `${where}: ${String(a)}, not ${b}`,
    ).toBeLessThanOrEqual(by + 1e-9);
  };
  if (wanted === null) expect(actual ?? null, at).toBeNull();
  else if (typeof wanted === "number") close(actual, wanted, near, at);
  else if (typeof wanted === "string" && typeof actual === "string") {
    if (COLOR.test(wanted) && COLOR.test(actual))
      channels(wanted).forEach((v, i) =>
        close(channels(actual)[i], v, 1, `${at}, color ${actual}`),
      );
    else if (PATH.test(wanted)) {
      expect(letters(actual), at).toBe(letters(wanted));
      const is = numbers(actual);
      numbers(wanted).forEach((v, i) => close(is[i], v, 0.1, `${at}, ${i}`));
    } else expect(actual, at).toBe(wanted);
  } else if (Array.isArray(wanted)) {
    expect(Array.isArray(actual), `${at} is a list`).toBe(true);
    expect(actual as unknown[], at).toHaveLength(wanted.length);
    wanted.forEach((one, i) =>
      expectLike((actual as unknown[])[i], one, near, `${at}[${i}]`),
    );
  } else if (typeof wanted === "object") {
    expect(typeof actual, at).toBe("object");
    for (const [key, value] of Object.entries(wanted))
      expectLike(
        (actual as Record<string, unknown> | null)?.[key],
        value,
        near,
        `${at}.${key}`,
      );
  } else expect(actual, at).toBe(wanted);
}
