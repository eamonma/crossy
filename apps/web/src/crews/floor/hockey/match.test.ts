// The rules, and time as it is drawn: first to five, whoever let it in serves, and nothing on a clock. The iPhone's
// own (HockeyMatchTests.swift), by the same names.
import { NUMBERS, Rink, long, minus, reach, xy } from "@crossy/air-hockey";
import type { Side, WayName } from "@crossy/air-hockey";
import { Dice } from "@crossy/air-hockey";
import { describe, expect, it } from "vitest";
import { Match } from "./match";

const FRAME = 1 / 120;
const WAYS: readonly WayName[] = ["steady", "keeper", "attacker", "banker"];
const run = (match: Match, seconds: number, dt = FRAME): void => {
  for (let k = 0; k < Math.round(seconds / dt); k += 1) match.advance(dt);
};
/** The glass is sent into a goal by hand. */
function score(side: Side, match: Match): void {
  const far = side === "far";
  match.start(xy(216, far ? 30 : 806), xy(0, far ? -1500 : 1500));
  run(match, 0.1);
}
const half = (match: Match): Side =>
  match.glass.at.y > Rink.middle.y ? "near" : "far";
/** The reader hits it, straight ahead. */
function serve(match: Match): void {
  const { at } = match.glass;
  match.place(xy(at.x, at.y + 90));
  for (let k = 0; k < 12; k += 1) {
    match.point(xy(at.x, at.y + 90 - k * 9));
    match.advance(FRAME);
  }
}

describe("a match", () => {
  it("moves nothing until the reader serves, and then draws nothing", () => {
    const match = new Match("steady", 7);
    let frames = 0;
    while (match.advance(FRAME) && frames < 1200) frames += 1;
    expect(frames).toBeLessThan(400);
    expect(match.isWaiting).toBe(true);
    for (let k = 0; k < 120 * 20; k += 1)
      expect(match.advance(FRAME)).toBe(false);
    expect(match.score).toEqual({ mine: 0, theirs: 0 });
  });

  it("begins with a hit, and the glass is off", () => {
    const match = new Match("steady", 7);
    serve(match);
    expect(match.isWaiting).toBe(false);
    expect(match.hasBegun).toBe(true);
    expect(match.glass.speed.y).toBeLessThan(-200);
    expect(match.takeEvents()).toContainEqual(
      expect.objectContaining({ what: "hit", side: "near" }),
    );
  });

  it("has the mallet exactly where the hand puts it", () => {
    const match = new Match("steady", 7);
    for (let k = 0; k < 60; k += 1) {
      const at = xy(120 + k * 2, 640 - k);
      match.point(at);
      match.advance(FRAME);
      expect(match.shown.mine.x).toBeCloseTo(at.x, 9);
      expect(match.shown.mine.y).toBeCloseTo(at.y, 9);
    }
  });

  it.each(["far", "near"] as const)(
    "is served by whoever let it in: the %s goal",
    (side) => {
      const match = new Match("steady", 7);
      score(side, match);
      expect(match.score).toEqual(
        side === "far" ? { mine: 1, theirs: 0 } : { mine: 0, theirs: 1 },
      );
      run(match, 1.1);
      expect(half(match)).toBe(side);
    },
  );

  it("is to five, and the next hit begins again", () => {
    const match = new Match("steady", 7);
    for (let k = 0; k < 5; k += 1) {
      expect(match.winner).toBeNull();
      score("far", match);
      run(match, 1);
    }
    expect(match.winner).toBe("near");
    expect(match.score.mine).toBe(5);
    expect(half(match)).toBe("near");
    run(match, 5);
    expect(match.advance(FRAME)).toBe(false);
    serve(match);
    expect(match.winner).toBeNull();
    expect(match.score).toEqual({ mine: 0, theirs: 0 });
  });

  it("gives the glass to the other after seven seconds in one half", () => {
    const match = new Match("steady", 7);
    match.start(xy(60, 600), xy(3, 0));
    run(match, 6.8);
    expect(half(match)).toBe("near");
    run(match, 1.25);
    expect(half(match)).toBe("far");
    expect(match.score).toEqual({ mine: 0, theirs: 0 });
  });

  it.each([144, 120, 90, 60, 37])(
    "is drawn between two steps, evenly, at %i frames a second",
    (rate) => {
      const match = new Match("steady", 7);
      match.start(xy(200, 560), xy(0, -600));
      match.advance(1 / rate);
      let was = match.shown.glass.y;
      for (let k = 0; k < Math.floor(rate * 0.4); k += 1) {
        match.advance(1 / rate);
        const went = was - match.shown.glass.y;
        // What is left is only the glass slowing.
        expect(went).toBeGreaterThan((600 / rate) * 0.8);
        expect(went).toBeLessThan((600 / rate) * 1.01);
        was = match.shown.glass.y;
      }
    },
  );

  it("plays the same game at 60 frames a second as at 120", () => {
    // A hand that goes evenly is in the same place at every step, however often that is drawn.
    const at = (rate: number): Match => {
      const match = new Match("banker", 9);
      match.place(xy(216, 640));
      for (let k = 1; k <= rate * 0.5; k += 1) {
        match.point(xy(216, 640 - (k / rate) * 160));
        match.advance(1 / rate);
      }
      run(match, 5, 1 / rate);
      return match;
    };
    const [slow, fast] = [at(60), at(120)];
    expect(slow.score).toEqual(fast.score);
    expect(slow.glass.at.x).toBeCloseTo(fast.glass.at.x, 3);
    expect(slow.glass.at.y).toBeCloseTo(fast.glass.at.y, 3);
  });

  it.each(WAYS)(
    "with a frantic hand against %s, the glass is never in a mallet or a wall, nor stuck",
    (way) => {
      const match = new Match(way, 11);
      const dice = new Dice(11);
      const most = NUMBERS.glass.fastest * Rink.pace;
      let [still, longest, was] = [0, 0, match.shown.glass];
      for (let k = 0; k < 120 * 240; k += 1) {
        const p = match.glass.at;
        if (k % 3 === 0)
          match.point(
            xy(p.x + (dice.next() - 0.5) * 70, p.y + (dice.next() - 0.5) * 90),
          );
        match.advance(FRAME);
        if (match.isBetween || match.glass.goal !== null) continue;
        const { glass, shown } = match;
        expect(
          Rink.isOpen(glass.at) ||
            Rink.wall(glass.at).out + NUMBERS.glass.radius <= 0.06,
        ).toBe(true);
        // The step that brings it over the line is the other half's, which knows nothing of this mallet. It is never
        // drawn so.
        expect(long(minus(glass.at, match.shown.mine))).toBeGreaterThan(
          reach - most * Rink.step,
        );
        const drawn = xy(shown.glass.x, shown.glass.y);
        expect(long(minus(drawn, shown.mine))).toBeGreaterThan(reach - 0.4);
        expect(long(glass.speed)).toBeLessThanOrEqual(most + 1);
        const now = shown.glass;
        still =
          Math.hypot(now.x - was.x, now.y - was.y) < 0.03 && !match.isWaiting
            ? still + FRAME
            : 0;
        [longest, was] = [Math.max(longest, still), now];
      }
      expect(longest).toBeLessThan(7.5);
    },
  );

  it("stops with no hand on it, and goes on where it was with one", () => {
    const match = new Match("steady", 7);
    match.start(xy(200, 200), xy(0, -700));
    match.isHandDown = false;
    let seconds = 0;
    while (match.advance(FRAME) && seconds < 60) seconds += FRAME;
    expect(seconds).toBeLessThan(NUMBERS.match.rests + 0.1);
    const { glass } = match.shown;
    run(match, 30);
    expect(match.shown.glass).toEqual(glass);
    match.isHandDown = true;
    expect(match.advance(FRAME)).toBe(true);
  });

  it.each(WAYS)(
    "that is stopped goes on exactly as it would have against %s, even written down",
    (way) => {
      const match = new Match(way, 5);
      const play = (one: Match, from: number, to: number): void => {
        for (let k = from; k < to; k += 1) {
          one.point(
            xy(200 + 110 * Math.sin(k / 31), 620 - 70 * Math.sin(k / 23)),
          );
          one.advance(FRAME);
        }
      };
      play(match, 0, 1700);
      const again = Match.from(JSON.parse(JSON.stringify(match.keep())))!;
      match.stop();
      match.isHandDown = false;
      expect(match.advance(FRAME)).toBe(false);
      match.isHandDown = true;
      play(match, 1700, 4100);
      play(again, 1700, 4100);
      expect(again.shown).toEqual(match.shown);
      expect(again.score).toEqual(match.score);
    },
  );

  it("is not made of what this build cannot read", () => {
    const kept = JSON.parse(
      JSON.stringify(new Match("steady", 5).keep()),
    ) as Record<string, unknown>;
    for (const bad of [
      null,
      "",
      {},
      { ...kept, glass: null },
      { ...kept, owner: "left" },
      { ...kept, time: "soon" },
      { ...kept, mind: { ...(kept["mind"] as object), way: "cheats" } },
      { ...kept, score: { mine: 1 } },
    ])
      expect(Match.from(bad)).toBeNull();
    expect(Match.from(kept)).not.toBeNull();
  });

  it("gives another animal the far end in a match of its own, and never in the middle of a point", () => {
    const match = new Match("steady", 7);
    score("far", match);
    expect(match.canSeat).toBe(true);
    const at = match.shown.theirs;
    expect(match.seat("keeper")).toBe(true);
    expect(match.shown.theirs).toEqual(at);
    expect(match.score).toEqual({ mine: 0, theirs: 0 });
    expect(match.hasBegun).toBe(false);
    run(match, 1.1);
    expect(match.isWaiting).toBe(true);
    expect(half(match)).toBe("near");
    match.start(xy(216, 200), xy(0, 400));
    expect(match.canSeat).toBe(false);
    expect(match.seat("banker")).toBe(false);
  });
});
