import { describe, expect, it } from "vitest";
import { laid } from "./floor.test-util";
import { World, placedAt } from "./world";
import type { Told } from "./world";

const HOW = { s: 100, big: 1.6, over: 0 };
function floor(count: number) {
  const told: Told[] = [];
  const world = new World((one) => void told.push(one));
  const { places, tiles } = laid(count);
  world.lay(places, tiles);
  /** Until nothing moves, or ten seconds. */
  const rest = (): number => {
    let seconds = 0;
    while (world.step(1 / 60) && seconds < 10) seconds += 1 / 60;
    return seconds;
  };
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) world.step(1 / 60);
  };
  rest();
  told.length = 0;
  return { world, told, rest, run, first: world.slabAt(0, 1)! };
}

describe("at rest", () => {
  it.each([1, 25, 200])("%i slabs stop, and then nothing is drawn", (n) => {
    const { world } = floor(n);
    expect(world.step(1 / 60)).toBe(false);
    expect(world.slabs).toHaveLength(n);
  });

  it("no slab leaves its place, whatever is done to it", () => {
    const { world, rest, run } = floor(10);
    const before = world.slabs.map((s) => [s.x, s.y]);
    world.down("a", 0.2, 1.3, HOW);
    run(0.1);
    world.move("a", 0.9, 0.4, 12, -6);
    world.up("a");
    world.down("b", 0, 1, HOW);
    world.lift("b");
    world.move("b", 3, 3, 0, 0);
    run(0.3);
    world.up("b");
    rest();
    expect(world.slabs.map((s) => [s.x, s.y])).toEqual(before);
    for (const slab of world.slabs) {
      expect([slab.drawX, slab.drawY]).toEqual([slab.x, slab.y]);
      expect(Math.abs(slab.yaw)).toBeLessThanOrEqual(0.0451);
    }
  });
});

describe("a press", () => {
  it("tips the slab toward the finger, and its neighbours rock and settle", () => {
    const { world, told, run, rest, first } = floor(25);
    world.down("a", 0.4, 1, HOW);
    run(0.12);
    expect(first.tiltY).toBeGreaterThan(0.1);
    expect(first.z).toBeLessThan(-0.005);
    const next = world.slabAt(0, 2) ?? world.slabAt(1, 1)!;
    expect(Math.hypot(next.tiltX, next.tiltY)).toBeGreaterThan(0.001);
    expect(told[0]).toMatchObject({ what: "press", slab: first });
    world.up("a");
    expect(rest()).toBeLessThan(6);
    expect(first.tiltX).toBe(0);
  });

  it("on the ground does nothing", () => {
    const { world, told } = floor(3);
    expect(world.down("a", 9, 9, HOW).mode).toBe("ground");
    expect(world.down("b", 0, 0, HOW).mode).toBe("ground");
    expect(told).toEqual([]);
  });
});

describe("a finger that keeps still", () => {
  it("draws nothing once the slab has tipped", () => {
    const { world, rest } = floor(10);
    world.down("a", 0.3, 1, HOW);
    expect(rest()).toBeLessThan(3);
    expect(world.hands.size).toBe(1);
  });
});

describe("a finger across a slab", () => {
  it("plays the puzzle forwards and back, and let go the rest comes in", () => {
    const { world, run, rest, first } = floor(3);
    world.down("a", -0.45, 1, HOW);
    world.move("a", -0.2, 1, 1, 0);
    run(0.4);
    const early = first.at;
    expect(placedAt(first.tile!, first.to)).toBeLessThan(
      first.tile!.order.length / 2,
    );
    expect(first.settle).toBeLessThan(0.05);
    world.move("a", 0.3, 1, 1, 0);
    run(0.4);
    expect(first.at).toBeGreaterThan(early + 0.3);
    world.move("a", -0.42, 1, -1, 0);
    run(0.4);
    expect(first.at).toBeLessThan(0.05);
    world.up("a");
    rest();
    expect([first.at, first.settle]).toEqual([1, 1]);
  });

  it("goes on into the next slab", () => {
    const { world, run } = floor(25);
    world.down("a", 0, 1, HOW);
    const next = world.slabAt(1, 1)!;
    world.move("a", 0.9, 1, 5, 0);
    run(0.1);
    expect(world.hands.get("a")!.slab).toBe(next);
    expect(next.player).toBe("a");
  });

  it("does not play while the page may be what is moving", () => {
    const { world, first } = floor(3);
    world.down("a", 0, 1, HOW);
    world.move("a", 0.02, 1.2, 0, 3, false);
    expect(world.hands.get("a")!.moved).toBe(false);
    expect(first.player).toBeNull();
  });
});

describe("a hand kept still", () => {
  it("lifts the slab, turns it over, and drops it home once, hard", () => {
    const { world, told, run, rest, first } = floor(10);
    world.down("a", 0, 1, HOW);
    expect(world.lift("a")).toBe(first);
    world.move("a", 2, 3, 0, 0);
    run(0.8);
    expect(first.drawX).toBeCloseTo(2, 1);
    expect(first.size).toBeCloseTo(1.6, 1);
    world.turnOver(first);
    run(1);
    expect(Math.cos(first.flip)).toBeLessThan(-0.95);
    world.up("a");
    rest();
    expect(told.filter((t) => t.what === "land")).toHaveLength(1);
    expect([first.drawX, first.drawY, first.flip]).toEqual([0, 1, 0]);
  });

  it("two fingers hold two slabs", () => {
    const { world, run } = floor(25);
    world.down("a", 0, 1, HOW);
    world.down("b", 1, 0, HOW);
    world.lift("a");
    world.lift("b");
    run(0.4);
    expect(world.slabs.filter((s) => s.up > 0.5)).toHaveLength(2);
  });
});

describe("a flick", () => {
  it("runs on over the slabs it meets, and less motion stops it", () => {
    for (const still of [false, true]) {
      const { world, told, rest } = floor(50);
      world.still = still;
      world.down("a", -3, 1, HOW);
      world.move("a", -2.6, 1, 14, 0);
      world.up("a");
      rest();
      expect(told.some((t) => t.what === "skim")).toBe(!still);
    }
  });
});

describe("colour", () => {
  it("many in view are white, the newest is not, and a finger brings colour up where it goes", () => {
    const { world, run, rest, first } = floor(200);
    world.atRest = 0.06;
    world.wake();
    rest();
    expect(first.colour).toBe(0.06);
    expect(world.newest!.tile!.number).toBe(200);
    expect(world.newest!.colour).toBe(1);
    world.down("a", 0, 1, HOW);
    run(0.4);
    expect(first.colour).toBeGreaterThan(0.95);
    world.up("a");
    rest();
    expect(first.colour).toBe(0.06);
  });
});

describe("laying", () => {
  it("a page that comes later colours the slab that was waiting for it, which does not move", () => {
    const world = new World();
    const { places, tiles } = laid(4);
    world.lay(places, tiles.slice(0, 2));
    const waiting = world.slabAt(0, 1)!;
    expect(waiting.tile).toBeNull();
    world.lay(places, tiles);
    expect(world.slabAt(0, 1)).toBe(waiting);
    expect(waiting.tile!.number).toBe(1);
    expect(waiting.up).toBe(0);
  });

  it("a puzzle solved while somebody looks comes down into its place", () => {
    const { world, told, rest } = floor(3);
    const { places, tiles } = laid(4);
    world.lay(places, tiles);
    const slab = world.newest!;
    expect(slab.tile!.number).toBe(4);
    expect(slab.up).toBe(1);
    rest();
    expect(told.filter((t) => t.what === "land")).toEqual([
      expect.objectContaining({ slab }),
    ]);
  });
});

describe("held up to read", () => {
  it("stands where it is put, plays by the slider, and goes back", () => {
    const { world, run, rest, first } = floor(10);
    world.pin(first, 1, -1, 3);
    run(1.5);
    expect(first.size).toBeCloseTo(3, 1);
    world.play(first, "slider", 0.25);
    run(0.5);
    expect(first.at).toBeCloseTo(0.25, 2);
    // Nothing moves while it is held still, so nothing is drawn.
    expect(rest()).toBeLessThan(10);
    world.unpin();
    rest();
    expect([first.at, first.size]).toEqual([1, 0.945]);
  });
});
