import { describe, expect, it } from "vitest";
import { edgesOf } from "./ground";
import { laid } from "./floor.test-util";
import { Rim } from "./rim";
import { Tabletop } from "./tabletop";
import { PER_TURN } from "./table";
import { View } from "./view";
import { World } from "./world";
import type { Told } from "./world";

const TAU = Math.PI * 2;
function floor(count: number, still = false) {
  const told: Told[] = [];
  const world = new World((one) => void told.push(one));
  const { stones, tiles } = laid(count);
  world.still = still;
  world.lay(stones!, tiles);
  const view = new View();
  view.resize({ w: 440, h: 956, inset: { l: 12, r: 12, t: 92, b: 124 } });
  view.refit(edgesOf(stones!), world.grain);
  const top = new Tabletop();
  const rim = new Rim(world, view, top);
  const step = (): void => {
    rim.step(1 / 60);
    world.step(1 / 60);
  };
  top.raise(true, true);
  for (let i = 0; i < 90; i += 1) step();
  told.length = 0;
  const { x, y, r } = rim.onScreen;
  /** Where a finger on the rim is, so far round from the reader's side. */
  const at = (angle: number): [number, number] => [
    x + r * 0.78 * Math.sin(angle),
    y + r * 0.78 * Math.cos(angle),
  ];
  const ticks = (): number => told.filter((t) => t.what === "night").length;
  return { world, view, top, rim, step, at, told, ticks };
}

describe.each([1, 3, 8, 25, 200])("a finger round the rim, crew of %i", (n) => {
  it("moves nothing but the table's own angle, and that goes with the finger", () => {
    const { world, view, rim, step, at, ticks } = floor(n);
    const { cam } = view;
    const before = rim.onScreen;
    const back = Math.min(2.4 * TAU, ((n - 0.2) / PER_TURN) * TAU);
    rim.take(...at(0));
    step();
    let last = world.table.turn;
    const frames = Math.ceil(back / 0.04);
    let finger = rim.angleAt(...at(0));
    for (let i = 1; i <= frames; i += 1) {
      const p = at((back * i) / frames);
      const next = rim.angleAt(...p);
      const all = Math.atan2(Math.sin(next - finger), Math.cos(next - finger));
      finger = next;
      // Less the give there is for a finger that is only resting, once, as it sets off.
      const by = i === 1 ? all + rim.give : all;
      rim.drag(...p);
      expect(world.table.turn - last).toBeCloseTo(by, 9);
      expect(world.table.turn).toBeLessThan(last);
      last = world.table.turn;
      step();
      expect(world.table.turn).toBe(last);
      expect(view.cam).toBe(cam);
      const now = rim.onScreen;
      expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(0.1);
      expect(Math.abs(now.r - before.r)).toBeLessThan(0.1);
    }
    expect(world.table.there).toBe(n - Math.round((back / TAU) * PER_TURN));
    expect(ticks()).toBe(n - world.table.there);
  });

  it("held still for two seconds with a tremble, nothing changes", () => {
    for (const rest of [0.35, 0.5, 0.65, 0.9]) {
      const { world, rim, step, at, told } = floor(n);
      const a = (rest / PER_TURN) * TAU;
      rim.take(...at(0));
      step();
      for (let i = 1; i <= 10; i += 1) rim.drag(...at((a * i) / 10));
      for (let i = 0; i < 40; i += 1) step();
      told.length = 0;
      let settled = Number.NaN;
      const { there, turn } = world.table;
      const [x, y] = at(a);
      for (let i = 0; i < 120; i += 1) {
        rim.drag(x + (i % 2 === 0 ? 0.5 : -0.5), y);
        step();
        expect(world.table.there).toBe(there);
        // Nor does the rim itself so much as shiver.
        expect(Math.abs(world.table.turn - turn)).toBeLessThan(0.006);
        if (i > 1) expect(world.table.turn).toBe(settled);
        settled = world.table.turn;
      }
      expect(told).toEqual([]);
    }
  });
});

describe("the rim", () => {
  it("thrown, there is one tick for each puzzle that goes and one for each that comes", () => {
    const { world, rim, step, ticks } = floor(60);
    rim.take(...floor(60).at(0));
    step();
    rim.letGo(-9);
    let least = 60;
    for (let i = 0; i < 1200; i += 1) {
      step();
      least = Math.min(least, world.table.there);
    }
    expect(least).toBeLessThan(50);
    expect(world.table.there).toBe(60);
    expect(ticks()).toBe(2 * (60 - least));
  });

  it("taken with the view close up it shows all of it first, and only then turns", () => {
    const { world, view, rim, step, at } = floor(25);
    view.zoomBy(2.5);
    rim.take(...at(0));
    rim.drag(...at(0.5));
    step();
    expect(world.table.turn).toBe(0);
    for (let i = 0; i < 60; i += 1) step();
    expect(view.cam).toEqual(view.whole);
    rim.drag(...at(0.7));
    expect(world.table.turn).toBeCloseTo(-0.2, 1);
  });

  it("rocking by itself it is not turned: the table stays down and the view is nobody's to hold", () => {
    const { world, top, rim, step, told } = floor(25);
    top.raise(false);
    for (let i = 0; i < 120; i += 1) step();
    told.length = 0;
    world.table.rock();
    let least = 0;
    for (let i = 0; i < 60; i += 1) {
      step();
      least = Math.min(least, world.table.turn);
      expect([rim.turned, top.up]).toEqual([false, 0]);
    }
    expect(least).toBeLessThan(-0.15);
    expect([world.table.turn, told.length]).toEqual([0, 0]);
  });

  it("while it is turned nobody can bring the view closer", () => {
    const { rim, step, at } = floor(25);
    expect(rim.turned).toBe(false);
    rim.take(...at(0));
    step();
    rim.drag(...at(1));
    expect(rim.turned).toBe(true);
    rim.letGo(0);
    for (let i = 0; i < 30; i += 1) step();
    expect(rim.turned).toBe(true);
    for (let i = 0; i < 400; i += 1) step();
    expect(rim.turned).toBe(false);
  });
});
