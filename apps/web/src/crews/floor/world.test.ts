import { describe, expect, it } from "vitest";
import { blank, laid, laidAs } from "./floor.test-util";
import { World, placedAt } from "./world";
import type { Told } from "./world";

function floor(of: number | ReturnType<typeof laidAs>) {
  const told: Told[] = [];
  const world = new World((one) => void told.push(one));
  const { stones, tiles } = typeof of === "number" ? laid(of) : of;
  world.lay(stones!, tiles);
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
  return { world, told, rest, run, first: world.of(1)! };
}

describe("at rest", () => {
  it.each([1, 25, 200])("%i slabs stop, and then nothing is drawn", (n) => {
    const { world } = floor(n);
    expect(world.step(1 / 60)).toBe(false);
    expect(world.slabs).toHaveLength(n);
  });

  it("each is as large as its puzzle, and all of them show the same colour", () => {
    const { world } = floor(laidAs([blank(15), blank(5), blank(21)]));
    expect(world.of(2)!.w).toBeCloseTo(1 / 3);
    expect(world.of(3)!.h).toBeCloseTo(1.4);
    expect(world.slabs.map((slab) => slab.colour)).toEqual([1, 1, 1]);
  });
});

describe("something heavy lands on one", () => {
  it("it tips that way, its neighbours rock, and all of it settles where it was", () => {
    const { world, told, run, rest, first } = floor(25);
    const before = world.slabs.map((s) => [s.x, s.y]);
    world.strike(first, first.x + 0.3, first.y, 0.8);
    run(0.1);
    expect(first.tiltY).toBeGreaterThan(0.02);
    const next = world.beside(first)!;
    expect(Math.hypot(next.tiltX, next.tiltY)).toBeGreaterThan(0.001);
    expect(told[0]).toMatchObject({ what: "press", slab: first });
    expect(rest()).toBeLessThan(6);
    expect([first.tiltX, first.z]).toEqual([0, 0]);
    expect(world.slabs.map((s) => [s.x, s.y])).toEqual(before);
  });
});

describe("one taken up", () => {
  it("comes up, plays forwards and back, and set down lands once, softly, with all of it filled in and nothing beside it stirred", () => {
    const { world, told, run, rest, first } = floor(10);
    world.take(first);
    run(1.5);
    expect(first.up).toBeCloseTo(1, 1);
    // Nothing moves while it is held still, so nothing is drawn.
    expect(rest()).toBeLessThan(10);
    world.play(first, "hand", 0.25);
    run(0.5);
    expect(first.at).toBeCloseTo(0.25, 2);
    expect(first.settle).toBeLessThan(0.05);
    expect(placedAt(first.tile!, first.to)).toBeLessThan(
      first.tile!.order.length / 2,
    );
    world.setDown();
    let stirred = 0;
    while (world.step(1 / 60))
      for (const { tiltX, tiltY } of world.slabs)
        stirred = Math.max(stirred, Math.abs(tiltX) + Math.abs(tiltY));
    expect(stirred).toBe(0);
    expect(told.filter((t) => t.what === "land")).toEqual([
      { what: "land", slab: first, force: 0.1 },
    ]);
    expect([first.at, first.settle, first.up]).toEqual([1, 1, 0]);
  });

  it("taken again on its way down it turns round where it is, and has not landed", () => {
    const { world, told, run, first } = floor(10);
    world.take(first);
    run(1.5);
    world.setDown();
    run(0.2);
    const { up, upV } = first;
    expect(up).toBeLessThan(0.8);
    expect(upV).toBeLessThan(0);
    world.take(first);
    expect([world.up, world.falling]).toEqual([first, null]);
    expect([first.up, first.upV]).toEqual([up, upV]);
    run(1.5);
    expect(first.up).toBeCloseTo(1, 1);
    expect(told.some(({ what }) => what === "land")).toBe(false);
  });

  it("with another taken up, the one on its way down lies in its place, and says so", () => {
    const { world, told, run, first } = floor(10);
    world.take(first);
    run(1.5);
    world.setDown();
    run(0.2);
    world.take(world.of(2)!);
    expect([first.up, first.at, first.settle]).toEqual([0, 1, 1]);
    expect(told.filter((t) => t.what === "land")).toEqual([
      { what: "land", slab: first, force: 0.1 },
    ]);
  });

  it("there is one at a time", () => {
    const { world, run, first } = floor(10);
    world.take(first);
    run(0.5);
    world.take(world.of(2)!);
    expect(first.held).toBe(false);
    expect(world.up).toBe(world.of(2));
  });
});

describe("colour", () => {
  it("away from the light every board keeps its own, and one that is stood on has all of it", () => {
    const { world, rest, first } = floor(200);
    world.atRest = 0.8;
    world.wake();
    rest();
    expect(new Set(world.slabs.map((slab) => slab.colour))).toEqual(
      new Set([0.8]),
    );
    world.kept = first;
    world.wake();
    rest();
    expect(first.colour).toBe(1);
    world.kept = null;
    world.wake();
    rest();
    expect(first.colour).toBe(0.8);
  });
});

describe("laying", () => {
  it("every stone is there with the first page, blank, and a later one colours it where it lies", () => {
    const { stones, tiles } = laid(120);
    const world = new World();
    world.lay(stones!, tiles.slice(0, 50));
    expect(world.slabs).toHaveLength(120);
    expect(world.table.there).toBe(120);
    const waits = world.of(1)!;
    expect([waits.tile, waits.colour]).toEqual([null, 0]);
    const order = [...world.slabs];
    world.lay(stones!, tiles);
    expect(world.slabs).toEqual(order);
    expect(world.of(1)).toBe(waits);
    expect(waits.falls).toBe(false);
    for (let i = 0; i < 6; i += 1) world.step(1 / 60);
    expect(waits.colour).toBeGreaterThan(0.1);
    expect(waits.colour).toBeLessThan(0.9);
  });

  it("a puzzle solved while somebody looks comes down into its place", () => {
    const { world, told, rest } = floor(3);
    const { stones, tiles } = laid(4);
    world.lay(stones!, tiles);
    const slab = world.newest!;
    expect(slab.number).toBe(4);
    expect(slab.z).toBeGreaterThan(1);
    rest();
    expect(told.filter((t) => t.what === "land")).toEqual([
      expect.objectContaining({ slab }),
    ]);
    expect(slab.z).toBe(0);
  });
});

describe("the table turned back", () => {
  it("those after it are gone from under a finger too, and come back", () => {
    const { world, run } = floor(6);
    const last = world.of(6)!;
    world.table.hold(5);
    run(1.5);
    expect(last.here).toBe(0);
    expect(world.slabAt(last.x, last.y)).toBeNull();
    expect(world.nearest(last.x, last.y)).not.toBe(last);
    world.table.letGo(0);
    run(4);
    expect(world.slabAt(last.x, last.y)).toBe(last);
  });
});
