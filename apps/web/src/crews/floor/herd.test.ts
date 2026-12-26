import { describe, expect, it } from "vitest";
import { laid } from "./floor.test-util";
import { World } from "./world";
import type { Told } from "./world";

const HOW = { s: 100, big: 1.6, over: 0 };
/** A crew whose puzzles lead with these, in the order laid. */
function floor(leads: readonly (string | null)[], by: readonly number[] = [1]) {
  const told: Told[] = [];
  const { places, tiles } = laid(leads.length);
  const world = new World(
    (one) => void told.push(one),
    (tile) => (tile.lead!.kind === "unheard-of" ? null : { x: 0.1, y: 0.2 }),
  );
  world.lay(
    places,
    tiles.map((tile) => {
      const kind = leads[tile.number - 1]!;
      return { ...tile, lead: kind === null ? null : { kind, by, cell: 0 } };
    }),
  );
  const run = (seconds: number): boolean => {
    let more = true;
    for (let t = 0; t < seconds; t += 1 / 60) more = world.step(1 / 60);
    return more;
  };
  run(1.5);
  told.length = 0;
  const slab = (number: number) =>
    world.slabs.find((one) => one.tile!.number === number)!;
  const of = (kind: string) => world.herd.animals.get(kind)!;
  return { world, told, run, slab, of };
}

describe("the animals", () => {
  it("one of each kind, on the last puzzle that earned it, and then everything rests", () => {
    const { world, run, slab, of } = floor([
      "closer",
      "sprinter",
      null,
      "closer",
      "unheard-of",
    ]);
    expect([...world.herd.animals.keys()].sort()).toEqual([
      "closer",
      "sprinter",
    ]);
    expect(of("closer").home).toBe(slab(4));
    expect(of("closer").x).toBeCloseTo(slab(4).x + 0.0945, 6);
    expect(of("sprinter").home).toBe(slab(2));
    expect(run(0.5)).toBe(false);
  });

  it("turned back it stands where it stood, and comes forward again", () => {
    const { world, run, slab, of } = floor(["closer", "sprinter", "closer"]);
    world.table.hold(2);
    run(1.5);
    expect(slab(3).here).toBe(0);
    expect(world.slabAt(slab(3).x, slab(3).y)).toBeNull();
    expect(of("closer").home).toBe(slab(1));
    world.table.hold(0);
    run(1.5);
    expect(of("sprinter").here).toBe(0);
    world.table.letGo(0);
    run(6);
    expect(of("closer").home).toBe(slab(3));
    expect(world.slabs.every((one) => one.here === 1)).toBe(true);
  });

  it("pressed, it hops and stays, and its puzzle keeps only the squares of whoever it is for", () => {
    const { world, told, run, slab, of } = floor(["closer", null]);
    const closer = of("closer");
    const at = [closer.x, closer.y];
    const hand = world.down("a", closer.x, closer.y - 0.1, HOW);
    expect([hand.mode, hand.animal]).toEqual(["animal", closer]);
    run(0.3);
    expect(slab(1).only).toBe(0b10);
    expect(slab(1).alone).toBeGreaterThan(0.9);
    expect(slab(2).alone).toBe(0);
    world.up("a");
    run(2);
    expect([closer.x, closer.y]).toEqual(at);
    expect(told.some((one) => one.what === "foot")).toBe(true);
    expect(slab(1).alone).toBe(0);
  });

  it("a moment of the whole room keeps everyone's squares", () => {
    const { world, run, slab } = floor(["wave"], []);
    world.herd.shown = "wave";
    world.wake();
    run(0.5);
    expect(slab(1).alone).toBe(0);
  });

  it("carried to another puzzle it stands there, and still answers for its own", () => {
    const { world, run, slab, of } = floor(["closer", null, null]);
    const closer = of("closer");
    world.down("a", closer.x, closer.y - 0.1, HOW);
    const to = slab(3);
    world.move("a", to.x, to.y, 0, 0);
    run(0.5);
    expect(closer.high).toBeGreaterThan(0.2);
    world.up("a");
    run(3);
    expect(world.slabAt(closer.x, closer.y)).toBe(to);
    expect(closer.home).toBe(slab(1));
    expect(run(0.2)).toBe(false);
  });

  it("over bare ground it walks back, and on the table it turns with the table", () => {
    const { world, run, slab, of } = floor(["closer", null]);
    const closer = of("closer");
    const carry = (x: number, y: number): void => {
      world.down("a", closer.x, closer.y - 0.1, HOW);
      world.move("a", x, y, 0, 0);
      run(0.4);
      world.up("a");
      run(3);
    };
    carry(6, 6);
    expect(world.slabAt(closer.x, closer.y)).toBe(slab(1));
    carry(0.12, 0.05);
    expect(closer.onTable).toBe(true);
    const was = Math.atan2(closer.y, closer.x);
    world.table.hold(1);
    run(1.5);
    expect(Math.atan2(closer.y, closer.x)).not.toBeCloseTo(was, 1);
  });

  it("thrown, it slides on the glaze and stays on the floor; with less motion it is put down", () => {
    for (const still of [false, true]) {
      const { world, run, of } = floor(
        Array.from({ length: 50 }, (_, i) => (i === 0 ? "closer" : null)),
      );
      world.still = still;
      const closer = of("closer");
      world.down("a", closer.x, closer.y - 0.1, HOW);
      world.move("a", 0, 1.4, 6, 0);
      run(0.1);
      const x = closer.x;
      world.up("a");
      run(4);
      expect(closer.x - x > 0.5).toBe(!still);
      expect(world.slabAt(closer.x, closer.y)).not.toBeNull();
    }
  });

  it("is never too small to be made out", () => {
    const { world } = floor(["closer"]);
    expect(world.herd.width(20) * 20).toBe(36);
    expect(world.herd.width(300)).toBeLessThan(1);
  });
});
