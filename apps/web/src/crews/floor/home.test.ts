// A puzzle on its way from the hand back to its place (design/crews/PUZZLE-IN-HAND.md, "Home to the floor").
import { describe, expect, it } from "vitest";
import { Home, TOUCHES } from "./home";
import type { FromHand } from "./home";

const AT_REST: FromHand = {
  ...{ up: 1, upV: 0, turn: 0, turnV: 0, tip: 0, tipV: 0 },
  ...{ at: 1, settle: 1, effort: 0 },
};
/** Every step of it at so many a second, the first of them where it was. */
function goes(from: Partial<FromHand>, still = false, hz = 240) {
  const home = new Home({ ...AT_REST, ...from });
  const now = () => {
    const { up, turn, tip, at, settle, effort } = home;
    return { up, turn, tip, at, settle, effort };
  };
  const all = [now()];
  let touched = 0;
  while (!home.down && all.length < 5 * hz) {
    if (home.step(1 / hz, still)) touched += 1;
    all.push(now());
  }
  return { all, touched, seconds: (all.length - 1) / hz, hz };
}
type Kind = "up" | "turn" | "tip";
const speeds = ({ all, hz }: ReturnType<typeof goes>, kind: Kind): number[] =>
  all.slice(1).map((one, i) => (one[kind] - all[i]![kind]) * hz);

describe("home to the floor", () => {
  it.each([
    ["from its front", 0, 0.44],
    ["from its back", Math.PI, 0.56],
    ["from its back, a little the other way", -Math.PI, 0.56],
    ["halfway round", Math.PI / 2, 0.5],
  ])(
    "%s it takes as long as the rules say, and lands once",
    (_, turn, takes) => {
      const { all, seconds, touched } = goes({ turn });
      expect(seconds).toBeCloseTo(takes, 1);
      expect(touched).toBe(1);
      expect(all.at(-1)).toEqual({
        ...{ up: 0, turn: 0, tip: 0, at: 1, settle: 1, effort: 0 },
      });
    },
  );

  it("sets off at once, never jumps, and comes to a stand at its end", () => {
    for (const from of [
      {},
      { turn: Math.PI, tip: 0.3 },
      { turn: 0.4, turnV: 6, tip: -0.2, tipV: -3, upV: 1.5 },
      { up: 0.4, upV: 3 },
    ]) {
      const run = goes(from);
      for (const kind of ["up", "turn", "tip"] as const) {
        const all = speeds(run, kind);
        const most = Math.max(1, ...all.map(Math.abs));
        for (const [i, v] of all.slice(1).entries())
          expect(Math.abs(v - all[i]!)).toBeLessThan(most * 0.12);
        for (const v of all.slice(-3))
          expect(Math.abs(v)).toBeLessThan(0.05 * most);
      }
      // It begins at the speed it was going.
      expect(speeds(run, "up")[0]).toBeCloseTo(from.upV ?? 0, 0);
      expect(speeds(run, "turn")[0]).toBeCloseTo(from.turnV ?? 0, 0);
    }
    const quarter = goes({});
    expect(quarter.all[Math.round(0.11 * 240)]!.up).toBeLessThan(0.86);
  });

  it("is flat before it is down, and whole and as large as ever before that", () => {
    const { all, seconds, hz } = goes({
      turn: Math.PI,
      tip: 0.4,
      at: 0.3,
      settle: 0,
      effort: 0.6,
    });
    const by = (share: number) => all[Math.ceil(seconds * share * hz)]!;
    expect([by(0.86).turn, by(0.86).tip]).toEqual([0, 0]);
    // No edge of it goes through the floor.
    for (const one of all.filter(({ up }) => up > TOUCHES).slice(-1))
      expect(Math.abs(one.turn) + Math.abs(one.tip)).toBeLessThan(0.01);
    expect([by(0.61).at, by(0.61).effort]).toEqual([1, 0]);
    for (const [i, one] of all.slice(1).entries()) {
      expect(one.at).toBeGreaterThanOrEqual(all[i]!.at);
      expect(one.effort).toBeLessThanOrEqual(all[i]!.effort);
    }
  });

  it("not far up yet, it has less of a way to go", () => {
    expect(goes({ up: 0.5 }).seconds).toBeCloseTo(0.44 * Math.SQRT1_2, 1);
    expect(goes({ up: 0.05 }).seconds).toBeCloseTo(0.44 * 0.55, 1);
  });

  it("with less motion it sinks and never passes its mark, and lands once", () => {
    const { all, touched } = goes({ turn: Math.PI, tip: 0.2 }, true);
    expect(touched).toBe(1);
    for (const [i, one] of all.slice(1).entries()) {
      expect(one.up).toBeLessThanOrEqual(all[i]!.up);
      expect(Math.abs(one.turn)).toBeLessThanOrEqual(Math.abs(all[i]!.turn));
    }
    expect(all.at(-1)).toMatchObject({ up: 0, turn: 0, tip: 0 });
  });
});
