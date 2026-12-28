import { describe, expect, it } from "vitest";
import { blank, laid, laidAs } from "./floor.test-util";
import { World } from "./world";
import type { Told } from "./world";

/** A crew whose puzzles lead with these, in the order laid. */
function floor(
  leads: readonly (string | null)[],
  by: readonly number[] = [1],
  { stones, tiles } = laid(leads.length),
) {
  const told: Told[] = [];
  const world = new World(
    (one) => void told.push(one),
    (tile) => (tile.lead!.kind === "unheard-of" ? null : { x: 0.1, y: 0.2 }),
  );
  world.lay(
    stones!,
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
  const of = (kind: string) => world.herd.animals.get(kind)!;
  return { world, told, run, of, slab: (n: number) => world.of(n)! };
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
    expect(of("closer").x).toBeCloseTo(slab(4).x + 0.1, 6);
    expect(of("sprinter").home).toBe(slab(2));
    expect(run(0.5)).toBe(false);
  });

  it("turned back it stands where it stood, and comes forward again", () => {
    const { world, run, slab, of } = floor(["closer", "sprinter", "closer"]);
    world.table.hold(2);
    run(1.5);
    expect(of("closer").home).toBe(slab(1));
    world.table.hold(0);
    run(1.5);
    expect(of("sprinter").here).toBe(0);
    world.table.letGo(0);
    run(6);
    expect(of("closer").home).toBe(slab(3));
  });

  it("while the table turns nobody walks: one goes with its puzzle and the rest stay", () => {
    const { world, run, slab, of } = floor(["closer", "sprinter", "closer"]);
    const sprinter = { x: of("sprinter").x, y: of("sprinter").y };
    const { x, y } = of("closer");
    world.table.take("a", 0);
    // Back past the third puzzle, and a finger that never quite rests.
    for (let i = 1; i <= 90; i += 1) {
      world.table.drag(-0.45 + (i % 20 < 10 ? 0.035 : 0));
      run(1 / 60);
      expect([of("closer").x, of("closer").y]).toEqual([x, y]);
      expect(of("sprinter")).toMatchObject(sprinter);
    }
    expect(of("closer").here).toBe(0);
    expect(of("closer").home).toBe(slab(3));
    // Still for a moment, it stands where it stood then.
    run(1.5);
    expect(of("closer").home).toBe(slab(1));
    expect(of("closer").here).toBe(1);
  });

  it("pressed, it hops and stays, and its puzzle keeps only the squares of whoever it is for", () => {
    const { world, told, run, slab, of } = floor(["closer", null]);
    const at = [of("closer").x, of("closer").y];
    world.herd.shown = "closer";
    world.herd.hop("closer");
    world.wake();
    run(0.5);
    expect(slab(1).only).toBe(0b10);
    expect(slab(1).alone).toBeGreaterThan(0.9);
    expect(slab(2).alone).toBe(0);
    world.herd.shown = null;
    run(2);
    expect([of("closer").x, of("closer").y]).toEqual(at);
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

  it("steps off a puzzle that is taken up, and goes back when that is down", () => {
    const { world, run, slab, of } = floor(["closer", null, null]);
    world.take(slab(1));
    run(1.5);
    const next = world.slabAt(of("closer").x, of("closer").y);
    expect(next).toBe(world.beside(slab(1)));
    world.setDown();
    run(3);
    expect(world.slabAt(of("closer").x, of("closer").y)).toBe(slab(1));
  });

  it("shoved, it slides on, stays on the floor and stands where it stops", () => {
    const { world, run, of } = floor(
      Array.from({ length: 50 }, (_, i) => (i === 0 ? "closer" : null)),
    );
    const closer = of("closer");
    const { x } = closer;
    world.herd.shove(closer, 5, 0.5);
    run(5);
    expect(closer.x - x).toBeGreaterThan(0.3);
    expect(world.slabAt(closer.x, closer.y)).not.toBeNull();
    expect(run(0.3)).toBe(false);
    // However hard, it does not go off the edge.
    world.herd.shove(closer, 26, -20);
    run(6);
    expect(world.slabAt(closer.x, closer.y)).not.toBeNull();
  });

  it("is never too small to be made out, and is small among small puzzles", () => {
    const { world } = floor(["closer"], [1], laidAs([blank(15)]));
    expect(world.herd.width(30) * 30).toBe(36);
    expect(world.herd.width(300)).toBeLessThan(1);
    const minis = floor(["closer"], [1], laidAs([blank(5)]));
    expect(minis.world.herd.width(300)).toBeLessThan(0.5);
  });
});
