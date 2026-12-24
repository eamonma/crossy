import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { dealOf, lookOf } from "./pick";

const FOUR = ["headline", "pileup", "camera", "compute"] as const;
const FIVE = [...FOUR, "weather"] as const;
/** The same on every run: a failure here is a failure tomorrow. */
const IDS = Array.from(
  { length: 20_000 },
  (_, i) =>
    `${(i * 2654435761).toString(16).padStart(12, "0").slice(-8)}-1111-4111-8111-${i.toString(16).padStart(12, "0")}`,
);

describe("lookOf", () => {
  it("spreads the asks evenly", () => {
    const got = new Map<string, number>();
    for (const id of IDS) {
      const look = lookOf(id, FOUR)!;
      got.set(look, (got.get(look) ?? 0) + 1);
    }
    for (const look of FOUR) {
      const share = got.get(look)! / IDS.length;
      expect(share, look).toBeGreaterThan(0.235);
      expect(share, look).toBeLessThan(0.265);
    }
  });

  it("moves only what goes to a look that is added", () => {
    let moved = 0;
    for (const id of IDS) {
      const [was, is] = [lookOf(id, FOUR), lookOf(id, FIVE)];
      if (was === is) continue;
      expect(is).toBe("weather");
      moved += 1;
    }
    expect(moved / IDS.length).toBeGreaterThan(0.185);
    expect(moved / IDS.length).toBeLessThan(0.215);
  });

  it("moves only the asks of a look that is taken out", () => {
    const left = FOUR.filter((look) => look !== "camera");
    for (const id of IDS.slice(0, 4_000)) {
      const was = lookOf(id, FOUR);
      if (was !== "camera") expect(lookOf(id, left)).toBe(was);
    }
  });

  it("gives an ask the same look however the list is ordered, and every time", () => {
    for (let i = 0; i < 200; i += 1) {
      const id = randomUUID();
      const look = lookOf(id, FOUR);
      expect(lookOf(id, FOUR)).toBe(look);
      expect(lookOf(id, [...FOUR].reverse())).toBe(look);
    }
  });

  // A change to the hash would show friends on an old tab and a new one different looks.
  it.each([
    ["00000000-0000-4000-8000-000000000000", "pileup"],
    ["6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f", "camera"],
    ["b3a1c9d2-0f4e-4c11-a7d5-9e8f70615243", "compute"],
    ["0b9f3f0e-6d3c-4a57-8a77-5d1f2f0c9e11", "headline"],
    ["a1", "pileup"],
  ])("%s is %s", (id, look) => expect(lookOf(id, FOUR)).toBe(look));

  it("has no look where there are none", () =>
    expect(lookOf("a1", [])).toBeNull());
});

it("dealOf: one number for an ask, and not its neighbour's", () => {
  expect(dealOf("a1")).toBe(dealOf("a1"));
  expect(dealOf("a1")).not.toBe(dealOf("a2"));
  expect(Number.isInteger(dealOf(IDS[0]!))).toBe(true);
});
