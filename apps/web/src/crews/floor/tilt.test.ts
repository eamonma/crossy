import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { spring } from "./motion";
import { Tilt } from "./tilt";

const R = 170;
const settle = (tilt: Tilt, at = 1): void => {
  for (let i = 0; i < 400 && tilt.step(1 / 60, at, false); i += 1);
};

describe("a puzzle turned in the glass", () => {
  it("to the left its squares come off, all of them within a turn a thumb can make", () => {
    const tilt = new Tilt();
    tilt.take();
    expect(tilt.shows).toBeNull();
    tilt.drag(-R * 0.5, 0, R);
    expect(tilt.shows).toBeGreaterThan(0.2);
    expect(tilt.shows).toBeLessThan(0.8);
    tilt.drag(-R * 1.1, 0, R);
    expect(tilt.shows).toBe(0);
    tilt.letGo(0, 0, R);
    // It waits for the squares, and comes round with them.
    tilt.step(1 / 60, 0.2, false);
    expect(tilt.a).toBeLessThan(-0.7);
    settle(tilt);
    expect(tilt.a).toBe(0);
  });

  it("to the right it goes over past half way, or when it is flicked, and comes back the same way", () => {
    const tilt = new Tilt();
    tilt.take();
    tilt.drag(R * 0.4, 0, R);
    tilt.letGo(0, 0, R);
    expect(tilt.over).toBe(false);
    tilt.take();
    tilt.drag(R * 0.4, 0, R);
    tilt.letGo(900, 0, R);
    settle(tilt);
    expect([tilt.over, tilt.backs, tilt.a]).toEqual([true, true, Math.PI]);
    expect(tilt.shows).toBeNull();
    tilt.take();
    tilt.drag(-R * 1.4, 0, R);
    tilt.letGo(0, 0, R);
    settle(tilt);
    expect([tilt.over, tilt.a]).toEqual([false, 0]);
  });
});

/** One with its back to the reader, at rest. */
const over = (): Tilt => {
  const tilt = new Tilt();
  tilt.turnOver();
  settle(tilt);
  expect([tilt.over, tilt.a]).toEqual([true, Math.PI]);
  return tilt;
};
const REACH = R * 0.92;

describe("a puzzle's back in the light", () => {
  it("stays with the finger past that, and comes home to it from as far as one", () => {
    for (const past of [0.7, -0.7, 0.95, -0.95]) {
      const tilt = over();
      tilt.take();
      tilt.drag(past * REACH, R * 3, R);
      expect(tilt.a).toBeCloseTo(Math.PI + past, 9);
      expect(tilt.b).toBeCloseTo(0.5, 9);
      tilt.letGo(0, 0, R);
      settle(tilt);
      expect([tilt.over, tilt.a, tilt.b]).toEqual([true, Math.PI, 0]);
    }
  });
});

describe("round, either way (vectors/puzzle-in-hand)", () => {
  const folder = resolve(
    import.meta.dirname,
    "../../../../../vectors/puzzle-in-hand",
  );
  interface Case {
    readonly name: string;
    readonly given: {
      readonly from: "front" | "back";
      readonly turned: number;
      readonly speed: number;
    };
    readonly then: {
      readonly rests: "front" | "back";
      readonly by: "back" | "on" | null;
    };
  }
  const { rests } = JSON.parse(
    readFileSync(resolve(folder, "rests.json"), "utf-8"),
  ) as { rests: Case[] };
  it("has no file there that is not read", () => {
    expect(readdirSync(folder).sort()).toEqual(["README.md", "rests.json"]);
    expect(rests).toHaveLength(10);
  });
  it.each(rests.map((c) => [c.name, c] as const))(
    "%s",
    (_, { given, then }) => {
      const tilt = given.from === "back" ? over() : new Tilt();
      tilt.take();
      tilt.drag(given.turned * REACH, 0, R);
      const was = tilt.a;
      tilt.letGo(given.speed * R, 0, R);
      // The same turn said by another number: it is on the far side of the front then, and goes on to that.
      expect(tilt.a).toBeCloseTo(then.by === "on" ? was - 2 * Math.PI : was, 9);
      settle(tilt);
      expect(tilt.a).toBe(then.rests === "back" ? Math.PI : 0);
      expect(tilt.over).toBe(then.rests === "back");
    },
  );
  it("rests nowhere halfway", () => {
    for (let turned = 0.1; turned < 2.3; turned += 0.2)
      for (const speed of [-900, -200, 0, 200, 900])
        for (const tilt of [new Tilt(), over()]) {
          tilt.take();
          tilt.drag(turned * REACH, 0, R);
          tilt.letGo(speed, 0, R);
          settle(tilt);
          expect([0, Math.PI]).toContain(tilt.a);
        }
  });
  it("goes on at the speed of the hand, both ways", () => {
    const tilt = new Tilt();
    tilt.take();
    tilt.drag(0.9 * REACH, 0, R);
    tilt.letGo(5 * REACH, 2 * R * 1.5, R);
    const was = { a: tilt.a, b: tilt.b };
    tilt.step(1 / 240, 1, false);
    expect((tilt.a - was.a) * 240).toBeGreaterThan(4.2);
    expect((tilt.b - was.b) * 240).toBeGreaterThan(1.7);
  });
  it("from the far side its front is the front, and to the left of that the squares come off as ever", () => {
    const tilt = over();
    tilt.take();
    tilt.drag(1.4 * REACH, 0, R);
    tilt.letGo(0, 0, R);
    settle(tilt);
    tilt.take();
    tilt.drag(-R * 0.5, 0, R);
    expect(tilt.shows).toBeGreaterThan(0.2);
    expect(tilt.shows).toBeLessThan(0.8);
  });
  it("taken again before it is still, a little to the left of flat, it has all its squares until it is turned further", () => {
    const tilt = over();
    tilt.take();
    tilt.drag(1.4 * REACH, 0, R);
    tilt.letGo(0, 0, R);
    while (tilt.a < -0.5) tilt.step(1 / 120, 1, false);
    tilt.take();
    tilt.drag(1, 0, R);
    expect(tilt.shows).toBeNull();
    tilt.drag(-R * 0.5, 0, R);
    expect(tilt.shows).toBeLessThan(0.8);
  });
  it("caught on its way round the far side it stays where it is under the finger, with all its squares", () => {
    const tilt = over();
    tilt.take();
    tilt.drag(1.05 * REACH, 0, R);
    tilt.letGo(0, 0, R);
    tilt.step(1 / 60, 1, false);
    const was = tilt.a + 2 * Math.PI;
    tilt.take();
    tilt.drag(-0.3 * REACH, 0, R);
    expect(tilt.a).toBeCloseTo(was - 0.3, 9);
    expect(tilt.shows).toBeNull();
    tilt.letGo(0, 0, R);
    settle(tilt);
    expect(tilt.a).toBe(Math.PI);
  });
  it("by a button it goes the shortest way, and back as it came", () => {
    const tilt = over();
    tilt.turnOver();
    tilt.step(1 / 60, 1, false);
    expect(tilt.a).toBeLessThan(Math.PI);
    settle(tilt);
    // On its way round the far side it is nearer its back that way.
    tilt.turnOver();
    settle(tilt);
    tilt.take();
    tilt.drag(1.05 * REACH, 0, R);
    tilt.letGo(0, 0, R);
    tilt.turnOver();
    expect(tilt.a).toBeCloseTo(Math.PI + 1.05, 9);
    settle(tilt);
    expect(tilt.a).toBe(Math.PI);
  });
});

describe("its squares and its turn", () => {
  it("let go before the squares have come as far as it has been turned back, it does not jump out to them", () => {
    const tilt = new Tilt();
    tilt.take();
    tilt.drag(-0.3 * REACH, 0, R);
    tilt.letGo(0, 0, R);
    tilt.step(1 / 60, 0.2, false);
    expect(tilt.a).toBeGreaterThan(-0.31);
  });
});

describe("a puzzle on its way to the hand", () => {
  /** Step one until it rests, with how far it is up beside it, as the world has it. */
  const comes = (swings: boolean, still = false) => {
    const tilt = new Tilt();
    if (swings) tilt.arrives();
    let [up, v, t, most, at] = [0, 0, 0, 0, 0];
    for (let rest = 0; rest < 3;) {
      const more = tilt.step(1 / 60, 1, still);
      [up, v] = spring(up, v, 1, 3.2, still ? 1 : 0.78, 1 / 60);
      t += 1 / 60;
      if (tilt.a > most) [most, at] = [tilt.a, t];
      rest = more || Math.abs(v) + Math.abs(up - 1) > 0.006 ? 0 : rest + 1;
    }
    return { tilt, seconds: t, most: (most * 180) / Math.PI, at };
  };
  it("swings sixteen degrees past flat as it arrives, so that its other side is guessed at, and settles", () => {
    const { tilt, seconds, most, at } = comes(true);
    expect(most).toBeCloseTo(16, 0);
    // In the same movement: as it comes to the hand, and not after a pause there.
    expect(at).toBeGreaterThan(0.12);
    expect(at).toBeLessThan(0.36);
    expect(seconds - comes(false).seconds).toBeLessThan(0.5);
    expect([tilt.a, tilt.b, tilt.over]).toEqual([0, 0, false]);
  });
  it("with less motion it does not", () => {
    expect(comes(true, true).most).toBe(0);
  });
  it("a finger takes it over at any moment, from where it is", () => {
    for (let frames = 1; frames < 50; frames += 4) {
      const tilt = new Tilt();
      tilt.arrives();
      for (let i = 0; i < frames; i += 1) tilt.step(1 / 60, 1, false);
      const { a } = tilt;
      tilt.take();
      tilt.step(1 / 60, 1, false);
      expect(tilt.a).toBe(a);
      tilt.drag(17, 0, R);
      expect(tilt.a).toBeCloseTo(a + 17 / (R * 0.92), 9);
      tilt.letGo(0, 0, R);
      settle(tilt);
      expect(tilt.a).toBe(0);
    }
  });
  it("put back or turned over before it has settled, it does that", () => {
    const tilt = new Tilt();
    tilt.arrives();
    for (let i = 0; i < 6; i += 1) tilt.step(1 / 60, 1, false);
    tilt.turnOver();
    settle(tilt);
    expect(tilt.a).toBe(Math.PI);
  });
});
