import { describe, expect, it } from "vitest";
import { Crystal } from "./crystal";
import type { CrystalTold, Sizes } from "./crystal";
import { laid } from "./floor.test-util";
import { World } from "./world";

const SIZES: Sizes = {
  loose: 0.66,
  seat: 0.25,
  table: 0.42,
  top: 0.24,
  near: 0.6,
};

function floor(count: number, lead: string | null = null) {
  const told: CrystalTold[] = [];
  const world = new World(
    () => undefined,
    () => ({ x: 0, y: 0 }),
  );
  const { stones, tiles } = laid(count);
  world.lay(
    stones!,
    tiles.map((tile) =>
      lead === null || tile.number !== 1
        ? tile
        : { ...tile, lead: { kind: lead, by: [0], cell: 0 } },
    ),
  );
  const crystal = new Crystal(world, (one) => {
    told.push(one);
    if (one.what === "takes") {
      crystal.standOn(one.slab);
      world.take(one.slab);
    }
    if (one.what === "home") crystal.goHome();
  });
  /** Step until nothing moves, or for so long. */
  const run = (most = 12): number => {
    let t = 0;
    for (; t < most; t += 1 / 60) {
      const more = crystal.step(1 / 60, SIZES);
      if (!world.step(1 / 60) && !more) break;
    }
    return t;
  };
  run();
  const said = (what: CrystalTold["what"]) =>
    told.filter((one) => one.what === what);
  /** Lift it off the table and put it down here. */
  const put = (x: number, y: number, vx = 0, vy = 0): void => {
    crystal.grab(0, 0);
    crystal.leave();
    crystal.follow(x, y);
    run(1.5);
    crystal.letGo(vx, vy, SIZES);
  };
  return { world, crystal, told, run, said, put };
}

describe("the crystal's place", () => {
  it("on the table it is no larger than its seat, so it hides no puzzle", () => {
    const { crystal, run } = floor(25);
    expect(crystal.size(SIZES)).toBe(SIZES.seat);
    expect(crystal.z).toBeCloseTo(SIZES.top, 3);
    expect(run()).toBeLessThan(0.1);
  });

  it("pressed there and let go it is where it was, and nothing plays", () => {
    const { crystal, run, told } = floor(25);
    crystal.grab(0.1, 0.1);
    run(0.2);
    crystal.drop();
    expect(run()).toBeLessThan(0.1);
    expect([told, crystal.home]).toEqual([[], true]);
  });

  it("lifted off it is as large as a thing to hold, and set back it is home", () => {
    const { crystal, run, said } = floor(25);
    crystal.grab(0, 0);
    crystal.leave();
    crystal.follow(2, 2);
    run(1.5);
    expect(crystal.size(SIZES)).toBeCloseTo(SIZES.loose);
    crystal.follow(0.1, 0.2);
    run(1.5);
    crystal.letGo(0, 0, SIZES);
    expect(said("home")).toHaveLength(1);
    run();
    expect([crystal.x, crystal.y, crystal.home]).toEqual([0, 0, true]);
    expect(crystal.size(SIZES)).toBe(SIZES.seat);
  });

  it("flicked off the table it goes, though it is heavy and has hardly left when the hand lets go", () => {
    const { world, crystal, run, said } = floor(25);
    world.scale = 150;
    const flick = (speed: number): void => {
      crystal.grab(0, 0);
      crystal.leave();
      crystal.follow(0.3, 0.2);
      run(0.05);
      crystal.letGo(speed / 150, 0, SIZES);
    };
    flick(900);
    expect(said("home")).toHaveLength(0);
    run(0.3);
    expect(crystal.x).toBeGreaterThan(1);
    crystal.goHome();
    run();
    // Set down there, with a little speed still in the hand, it is back in its seat.
    flick(300);
    expect(said("home")).toHaveLength(1);
  });

  it("under a finger that keeps still nothing is drawn", () => {
    const { crystal, run } = floor(25);
    crystal.grab(0, 0);
    crystal.leave();
    crystal.follow(1.5, 1);
    expect(run()).toBeLessThan(6);
    expect(crystal.held).toBe(true);
  });
});

describe("let go", () => {
  it("it stops square on the nearest puzzle", () => {
    const { world, crystal, run, put } = floor(25);
    put(1.2, 1.6);
    run();
    const under = world.slabAt(crystal.x, crystal.y)!;
    expect([crystal.x, crystal.y]).toEqual([under.x, under.y]);
    expect(world.kept).toBe(under);
  });

  it("thrown it slides on over the puzzles, which rock, and says each it comes to", () => {
    const { crystal, run, said, put } = floor(200);
    put(0, 2, 0, 8);
    const from = crystal.y;
    run();
    expect(crystal.y - from).toBeGreaterThan(1);
    expect(said("over").length).toBeGreaterThan(2);
  });

  it("thrown as hard as anything it comes back to the floor", () => {
    const { world, crystal, run, put } = floor(10);
    put(0.8, 1.5, 90, 90);
    expect(run(20)).toBeLessThan(15);
    expect(world.slabAt(crystal.x, crystal.y)).not.toBeNull();
  });

  it("thrown at the table it is turned back from that with a thud", () => {
    const { said, run, put } = floor(200);
    put(0, 3, 0, -14);
    run();
    expect(said("thud").length).toBeGreaterThan(0);
  });
});

describe("sent to a puzzle", () => {
  it("goes there and takes it up", () => {
    const { world, crystal, run, said } = floor(50);
    crystal.send(world.of(40)!);
    expect(crystal.sent).toBe(true);
    run();
    expect(said("takes")).toEqual([{ what: "takes", slab: world.of(40) }]);
    expect(world.up).toBe(world.of(40));
  });
  it("with less motion it is there at once", () => {
    const { world, crystal } = floor(50);
    world.still = true;
    crystal.send(world.of(40)!);
    expect(world.up).toBe(world.of(40));
  });
});

describe("the animals it meets", () => {
  it("one it comes upon gently gets up and goes along, and is set down beside it", () => {
    const { world, crystal, run } = floor(25, "closer");
    const closer = world.herd.animals.get("closer")!;
    crystal.grab(0, 0);
    crystal.leave();
    for (let k = 0; k <= 60; k += 1) {
      crystal.follow((closer.x * k) / 60, ((closer.y - 0.3) * k) / 60);
      run(1 / 30);
    }
    run(1);
    expect(world.herd.rides).toBe(closer);
    crystal.follow(2, 2);
    run(1.5);
    expect([closer.x, closer.y]).toEqual([crystal.x, crystal.y]);
    crystal.letGo(0, 0, SIZES);
    crystal.goHome();
    run();
    expect(world.herd.rides).toBeNull();
    expect(world.slabAt(closer.x, closer.y)).not.toBeNull();
  });
  it("one it runs into is sent off over the glaze", () => {
    const { world, run, put } = floor(200, "closer");
    const closer = world.herd.animals.get("closer")!;
    const was = { x: closer.x, y: closer.y };
    put(-2, 1, 14, 0);
    run();
    expect(world.herd.rides).toBeNull();
    expect(Math.hypot(closer.x - was.x, closer.y - was.y)).toBeGreaterThan(0.2);
  });
});

describe("the crystal, with a puzzle on its way down in it", () => {
  it.each([false, true])(
    "goes home once that lies where it lay, and not before (less motion: %s)",
    (still) => {
      const { world, crystal, run } = floor(9);
      world.still = still;
      const slab = world.of(5)!;
      crystal.send(slab);
      run();
      expect(world.up).toBe(slab);
      world.setDown();
      crystal.goHome();
      while (world.falling !== null) {
        expect([crystal.x, crystal.y]).toEqual([slab.x, slab.y]);
        crystal.step(1 / 60, SIZES);
        world.step(1 / 60);
      }
      run();
      expect([crystal.x, crystal.y]).toEqual([0, 0]);
    },
  );
});
