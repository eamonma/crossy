// Runs every case of vectors/plans (PROTOCOL.md section 12f) against the functions beside this file. The
// vectors were written first and outrank them (CLAUDE.md).
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { countOf } from "./count";
import { planAfter } from "./follow";
import type { KeptPlan } from "./follow";

const folder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../vectors/plans",
);
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(folder, file), "utf-8")) as T;
const at = (time: string | null | undefined): Date | null =>
  time == null ? null : new Date(time);

it("reads every file of vectors/plans", () => {
  expect(readdirSync(folder).sort()).toEqual([
    "README.md",
    "count.json",
    "follow.json",
  ]);
});

describe("plans/count.json", () => {
  const cases = read<
    {
      name: string;
      given: {
        count: number;
        hours: number;
        since: string | null;
        uses: string[];
        now: string;
      };
      then: {
        left: number;
        startedAt?: string;
        resetsAt?: string;
        lastUsedAt?: string;
      };
    }[]
  >("count.json");
  it("has 12 cases", () => expect(cases).toHaveLength(12));
  it.each(cases)("$name", ({ given, then }) => {
    const { count, hours, since, uses, now } = given;
    expect(
      countOf(
        { count, hours },
        { since: at(since), uses: uses.map((use) => new Date(use)) },
        new Date(now),
      ),
    ).toEqual({
      left: then.left,
      startedAt: at(then.startedAt),
      resetsAt: at(then.resetsAt),
      lastUsedAt: at(then.lastUsedAt),
    });
  });
});

describe("plans/follow.json", () => {
  type Row = Omit<KeptPlan, "since"> & { since: string | null };
  const cases = read<
    {
      name: string;
      given: { kept: Row | null; flag: boolean | null; now: string };
      then: Row;
    }[]
  >("follow.json");
  const kept = (row: Row): KeptPlan => ({ ...row, since: at(row.since) });
  it("has 8 cases", () => expect(cases).toHaveLength(8));
  it.each(cases)("$name", ({ given, then }) => {
    expect(
      planAfter(
        given.kept && kept(given.kept),
        given.flag,
        new Date(given.now),
      ),
    ).toEqual(kept(then));
  });
});
