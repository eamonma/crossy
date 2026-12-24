// The body of `GET /me/usage` (PROTOCOL.md section 12f): what may be in it, and what a client makes of one.
import { describe, expect, it } from "vitest";
import { readUsage } from "./read";
import type { Usage } from "./wire";

/** Every field name in T, at any depth. */
type FieldsIn<T> = T extends string | number | boolean | null | undefined
  ? never
  : T extends readonly (infer U)[]
    ? FieldsIn<U>
    : { [K in keyof T]-?: K | FieldsIn<T[K]> }[keyof T];
/** INV-6: a new field fails to compile until it is written here. None is a letter, a clue or the words. */
type Allowed =
  | ("plan" | "limits" | "card")
  | ("name" | "count" | "hours" | "left" | "resetsAt" | "lastUsedAt")
  | ("puzzles" | "gameId" | "title" | "mask");
const nothingElse: [Exclude<FieldsIn<Usage>, Allowed>] extends [never]
  ? true
  : never = true;

const USAGE: Usage = {
  plan: "deluxe",
  limits: [
    {
      name: "slopPuzzles",
      count: 5,
      hours: 24,
      left: 3,
      resetsAt: "2027-01-16T10:10:00.000Z",
      lastUsedAt: "2027-01-15T11:00:00.000Z",
      puzzles: [{ gameId: "g1", title: "Coo d'État", mask: ["..#", "..."] }],
    },
  ],
  card: true,
};

describe("reading GET /me/usage", () => {
  it("INV-6: reads what is promised and drops what is not", () => {
    expect(nothingElse).toBe(true);
    expect(readUsage(USAGE)).toEqual(USAGE);
    const [limit] = USAGE.limits;
    const more = {
      ...USAGE,
      source: "given",
      limits: [
        {
          ...limit,
          puzzles: [{ ...limit!.puzzles![0], solution: ["A"], words: "cats" }],
        },
      ],
    };
    expect(readUsage(more)).toEqual(USAGE);
  });

  it("INV-6: leaves out a pattern with anything but black squares and white", () => {
    const [limit] = USAGE.limits;
    for (const mask of [["CAT"], [], [".#", "."], null])
      expect(
        readUsage({
          ...USAGE,
          limits: [{ ...limit, puzzles: [{ ...limit!.puzzles![0], mask }] }],
        })?.limits[0]?.puzzles,
      ).toEqual([]);
  });

  it("leaves out a limit it has no name for, and knows a thing that makes no puzzles", () => {
    const [limit] = USAGE.limits;
    const other = { ...limit, name: "somethingElse" };
    expect(readUsage({ ...USAGE, limits: [other, limit] })).toEqual(USAGE);
    expect(
      readUsage({ ...USAGE, limits: [{ ...limit, puzzles: null }] })?.limits[0]
        ?.puzzles,
    ).toBeNull();
  });

  it("is nothing for a body that is not one, or a plan it has no name for", () => {
    for (const body of [null, {}, { ...USAGE, plan: "grand" }, "deluxe"])
      expect(readUsage(body)).toBeNull();
  });
});
