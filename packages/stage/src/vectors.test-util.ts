// What the vectors' README says of how a case is read.
import { readFileSync } from "node:fs";
import { expect } from "vitest";
import type { Scene } from "./index";

export interface Case<Given, Then> {
  readonly name: string;
  readonly given: Given;
  readonly then: Then;
}
export const casesOf = <G, T>(name: string): readonly Case<G, T>[] =>
  JSON.parse(
    readFileSync(
      new URL(`../../../vectors/stage/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as readonly Case<G, T>[];

/** An object constrains what it lists, null is also what is not there, and numbers are near enough. */
export function expectLike(actual: unknown, wanted: unknown, at = "it"): void {
  if (wanted === null) expect(actual ?? null, at).toBeNull();
  else if (typeof wanted === "number") {
    expect(typeof actual, at).toBe("number");
    expect(
      Math.abs((actual as number) - wanted),
      `${at}: ${String(actual)}, not ${wanted}`,
    ).toBeLessThanOrEqual(0.001 + 1e-9);
  } else if (Array.isArray(wanted)) {
    expect(Array.isArray(actual), `${at} is a list`).toBe(true);
    expect(actual as unknown[], at).toHaveLength(wanted.length);
    wanted.forEach((one, i) =>
      expectLike((actual as unknown[])[i], one, `${at}[${i}]`),
    );
  } else if (typeof wanted === "object") {
    expect(typeof actual, at).toBe("object");
    for (const [key, value] of Object.entries(wanted as object))
      expectLike(
        (actual as Record<string, unknown> | null)?.[key],
        value,
        `${at}.${key}`,
      );
  } else expect(actual, at).toBe(wanted);
}

/** A scene by who is in it, as a case of `scenes.json` asks for it. */
export function byName({ board, cells, painted }: Scene) {
  const of = (kind: "letter" | "square" | "prop") =>
    Object.fromEntries(
      painted.flatMap((one) => (one.what === kind ? [[one.n, one]] : [])),
    );
  return {
    board,
    cells: Object.fromEntries(cells.map(({ n, color }) => [n, color])),
    letters: of("letter"),
    squares: of("square"),
    props: of("prop"),
    dark: painted.find((one) => one.what === "dark") ?? null,
    over: painted.map((one) =>
      one.what === "dark" ? "dark" : `${one.what} ${one.n}`,
    ),
  };
}
