// An animal that something else moves (hockey/): it goes nowhere by itself, and is there however bare the ground is.
import { describe, expect, it } from "vitest";
import { laid, tile } from "./floor.test-util";
import { World } from "./world";

function floor() {
  const world = new World(
    () => undefined,
    () => ({ x: 0, y: 0 }),
  );
  const { stones, tiles } = laid(3);
  world.lay(
    stones!,
    tiles.map((one) =>
      one.number === 1
        ? tile({ ...one, lead: { kind: "closer", by: [], cell: null } })
        : one,
    ),
  );
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) world.step(1 / 60);
  };
  run(1);
  return { world, run, closer: world.herd.animals.get("closer")! };
}
/** Far from every puzzle. */
const BARE = { x: 9, y: 9 };

describe("an animal that is led", () => {
  it("stays where it is put, over bare ground too, even one that had been left somewhere before", () => {
    const { run, closer } = floor();
    Object.assign(closer, { ...BARE, put: BARE, led: true });
    run(2);
    expect([closer.x, closer.y, closer.here]).toEqual([9, 9, 1]);
  });

  it("walks home once it is let go", () => {
    const { world, run, closer } = floor();
    const home = { x: closer.x, y: closer.y };
    Object.assign(closer, { ...BARE, led: true });
    run(0.5);
    closer.led = false;
    expect(world.step(1 / 60)).toBe(true);
    run(4);
    expect(closer.x).toBeCloseTo(home.x, 2);
    expect(closer.y).toBeCloseTo(home.y, 2);
  });

  it("keeps to a place of its own on the floor's ground, and goes back there when it is knocked away", () => {
    const { world, run, closer } = floor();
    closer.post = { x: 0.4, y: 0.9 };
    run(4);
    expect(closer.x).toBeCloseTo(0.4, 2);
    Object.assign(closer, { x: 1.2, y: 1.6 });
    world.herd.shove(closer, 0.5, 0);
    run(0.1);
    expect(closer.x).toBeGreaterThan(0.6);
    run(6);
    expect(closer.x).toBeCloseTo(0.4, 2);
    expect(closer.here).toBe(1);
  });
});
