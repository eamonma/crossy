// Which automatic versions a puzzle keeps (design/studio/ARCHITECTURE.md section 4.4).
import { describe, expect, it } from "vitest";
import { KEPT_MAX, thinned } from "./thinning";
import type { Dated } from "./thinning";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The start of a week, and so of a day and an hour. */
const NOW = new Date(Date.UTC(2026, 11, 24));

const made = (...ages: number[]): Dated[] =>
  ages.map((age) => ({
    id: String(age),
    createdAt: new Date(NOW.getTime() - age),
  }));
const keptOf = (versions: readonly Dated[], now = NOW): Dated[] => {
  const drop = new Set(thinned(versions, now));
  return versions.filter(({ id }) => !drop.has(id));
};
const every = (step: number, from: number, to: number): number[] =>
  Array.from(
    { length: Math.floor((to - from) / step) },
    (_, i) => from + i * step,
  );

describe("thinned", () => {
  it("drops nothing from none, one, or a day's few", () => {
    expect(thinned([], NOW)).toEqual([]);
    expect(thinned(made(400 * DAY), NOW)).toEqual([]);
    expect(thinned(made(...every(10 * MINUTE, 0, 8 * HOUR)), NOW)).toEqual([]);
  });

  it("keeps the newest of each hour for a week, of each day for a month, of each week after", () => {
    const hours = made(3 * DAY + 5 * MINUTE, 3 * DAY + 50 * MINUTE);
    expect(keptOf(hours)).toEqual(hours.slice(0, 1));
    const days = made(10 * DAY + HOUR, 10 * DAY + 20 * HOUR, 11 * DAY + HOUR);
    expect(keptOf(days)).toEqual([days[0], days[2]]);
    const weeks = made(70 * DAY + HOUR, 72 * DAY, 78 * DAY);
    expect(keptOf(weeks)).toEqual([weeks[0], weeks[2]]);
  });

  it("does not mind the order it is given", () => {
    const versions = made(...every(HOUR / 3, 0, 9 * DAY));
    const ids = (list: readonly Dated[]) => list.map(({ id }) => id).sort();
    expect(ids(keptOf([...versions].reverse()))).toEqual(ids(keptOf(versions)));
  });

  it("over the most it keeps, shortens every span and still reaches back to the oldest", () => {
    // Every ten minutes for two days, hourly for a week, daily for a month, weekly for ten weeks.
    const versions = made(
      ...every(10 * MINUTE, 0, 2 * DAY),
      ...every(HOUR, 2 * DAY, 7 * DAY),
      ...every(DAY, 7 * DAY, 30 * DAY),
      ...every(7 * DAY, 35 * DAY, 100 * DAY),
    );
    const kept = keptOf(versions);
    expect(kept.length).toBeLessThanOrEqual(KEPT_MAX);
    expect(kept.length).toBeGreaterThan(KEPT_MAX / 2);
    expect(kept[0]).toBe(versions[0]);
    const oldest = kept.at(-1)!.createdAt.getTime();
    expect(NOW.getTime() - oldest).toBeGreaterThan(90 * DAY);
  });

  it("lets the oldest go when there are more weeks than it keeps", () => {
    const versions = made(...every(7 * DAY, 0, 80 * 7 * DAY));
    expect(keptOf(versions)).toEqual(versions.slice(0, KEPT_MAX));
  });

  it("thinning as a maker works leaves no gap: two years of saves, each thinned as it comes", () => {
    // A small fixed generator: sessions of saves ten minutes apart, days off between them.
    let seed = 7;
    const random = (): number => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    let kept: Dated[] = [];
    let now = NOW.getTime();
    const start = now;
    const times: number[] = [];
    while (now < start + 730 * DAY) {
      for (let i = Math.floor(random() * 40); i >= 0; i -= 1) {
        now += 10 * MINUTE;
        times.push(now);
        kept = keptOf(
          [...kept, { id: String(now), createdAt: new Date(now) }],
          new Date(now),
        );
        expect(kept.length).toBeLessThanOrEqual(KEPT_MAX);
        expect(thinned(kept, new Date(now))).toEqual([]);
      }
      now += Math.ceil(random() * 3) * DAY;
    }
    const held = kept.map(({ createdAt }) => createdAt.getTime());
    expect(held.at(-1)).toBe(times.at(-1));
    // Within the last month a version is never far from any save that was made.
    for (const time of times.filter((t) => t > now - 30 * DAY))
      expect(
        Math.min(...held.map((h) => Math.abs(h - time))),
      ).toBeLessThanOrEqual(7 * DAY);
    // And the history is long: most of the last thirty weeks have one.
    expect(now - held[0]!).toBeGreaterThan(200 * DAY);
  });
});
