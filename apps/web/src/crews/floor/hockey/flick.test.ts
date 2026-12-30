// What is a flick and what is a drag (design/crews/AIR-HOCKEY.md, "The way in"). A hand here goes as hands do: quicker, and then slower, and it lets go somewhere on the way.
import { describe, expect, it } from "vitest";
import { Flick } from "./flick";

/** The hand goes `far` pixels in `time` seconds, and lets go at such a share of that. */
function moves({
  far,
  time,
  until,
  hz = 60,
}: {
  far: number;
  time: number;
  until: number;
  hz?: number;
}): boolean {
  const flick = new Flick();
  flick.comes();
  const goes = (t: number): void => {
    const k = Math.min(1, t / time);
    flick.goes(far * k ** 3 * (10 - 15 * k + 6 * k * k), 0, t);
  };
  for (let t = 0; t < time * until; t += 1 / hz) goes(t);
  goes(time * until);
  return flick.leaves(time * until);
}

describe("a glass let go while it is going", () => {
  it.each([
    ["a wrist and a mouse", { far: 450, time: 0.25 }],
    ["a small move of a mouse", { far: 220, time: 0.22 }],
    ["two fingers' breadth of a trackpad", { far: 180, time: 0.3 }],
    ["a finger", { far: 160, time: 0.14 }],
  ])("is flicked: %s", (_, hand) => {
    for (const hz of [60, 120, 144])
      for (const until of [0.45, 0.6, 0.7, 0.76])
        expect(moves({ ...hand, until, hz }), `${hz} ${until}`).toBe(true);
  });

  it("is not, brought to a puzzle, where a hand slows down", () => {
    for (const hz of [60, 120])
      for (const [far, time] of [
        [300, 0.5],
        [600, 0.4],
        [200, 0.9],
      ] as const)
        for (const until of [0.86, 0.92, 0.96, 1])
          expect(moves({ far, time, until, hz }), `${far} ${until}`).toBe(
            false,
          );
  });

  it("is not, however evenly it goes, under 200 pixels a second", () => {
    const evenly = (speed: number): boolean => {
      const flick = new Flick();
      flick.comes();
      for (let t = 0; t <= 1; t += 1 / 60) flick.goes(t * speed, 0, t);
      return flick.leaves(1);
    };
    expect(evenly(190)).toBe(false);
    expect(evenly(210)).toBe(true);
  });

  it("is not, once the hand has stopped with it", () => {
    const flick = new Flick();
    flick.comes();
    for (let t = 0; t <= 0.1; t += 1 / 60) flick.goes(t * 900, 0, t);
    expect(flick.leaves(0.2)).toBe(false);
  });

  it("is forgotten when a hand takes it again", () => {
    const flick = new Flick();
    flick.comes();
    for (let t = 0; t <= 0.1; t += 1 / 60) flick.goes(t * 900, 0, t);
    expect(flick.leaves(0.1)).toBe(true);
    expect(flick.goesOn).toBe(true);
    flick.comes();
    expect(flick.goesOn).toBe(false);
  });
});
