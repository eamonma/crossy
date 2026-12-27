import { describe, expect, it } from "vitest";
import { laid } from "./floor.test-util";
import { edgesOf } from "./ground";
import type { FloorChair } from "./look";
import { poseOf } from "./lying";
import { LEVEL, add, spin } from "./math";
import type { Pose } from "./math";
import { Performance } from "./performance";
import { Rim } from "./rim";
import { coverOver } from "./seats";
import { PER_TURN } from "./table";
import { Tabletop } from "./tabletop";
import type { Slab } from "./things";
import { View } from "./view";
import { World } from "./world";

const TAU = Math.PI * 2;
/** Everybody in crews of one to twelve, one of them asked and standing back. */
const CREWS = Array.from({ length: 12 }, (_, n) =>
  Array.from({ length: n + 1 }, (_, i): FloorChair => ({
    slot: i,
    turn: (i / (n + 1)) * TAU + Math.PI / 2,
    up: i !== 1,
    asked: i === 1,
  })),
);
function floor(count: number) {
  const world = new World();
  const { stones, tiles } = laid(count);
  world.lay(stones!, tiles);
  const view = new View();
  view.resize({ w: 440, h: 956, inset: { l: 12, r: 12, t: 92, b: 128 } });
  view.refit(edgesOf(stones!), world.grain);
  const top = new Tabletop();
  const rim = new Rim(world, view, top);
  const step = (): void => {
    rim.step(1 / 60);
    world.covered = top.up > 0;
    world.step(1 / 60);
  };
  const table = (): Pose => ({
    at: [0, 0, 0],
    q: LEVEL,
    k: top.radius(view.cam.s, 440, view.tableRoom, world.grain),
  });
  return { world, view, top, rim, step, table };
}
/** Nine points of its glaze: whatever stands over one is higher than that. */
function under(slab: Slab, pose: Pose, table: Pose): void {
  // No chair reaches further out than that.
  const near = Math.hypot(slab.x, slab.y) - Math.hypot(slab.w, slab.h) / 2;
  if (near > table.k * 1.9) return;
  for (const u of [-0.5, 0, 0.5])
    for (const v of [-0.5, 0, 0.5]) {
      const [x, y, z] = add(pose.at, spin(pose.q, [u * slab.w, v * slab.h, 0]));
      for (const chairs of CREWS) {
        const cover = coverOver(x, y, table, chairs);
        if (cover !== null && z >= cover)
          expect.fail(
            `puzzle ${slab.number} is ${z.toFixed(2)} high under ${cover.toFixed(2)}, crew of ${chairs.length}`,
          );
      }
    }
}

describe("no puzzle is ever seen through a chair or the table", () => {
  it.each([1, 2, 3, 5, 8, 13, 25, 60, 200])(
    "turned back a whole turn and home again, of %i",
    (count) => {
      const { world, top, rim, step, table } = floor(count);
      const checks = (): void => {
        const now = table();
        for (const slab of world.slabs)
          if (slab.here > 0 && slab.here < 1) under(slab, poseOf(slab), now);
      };
      top.raise(true, true);
      for (let i = 0; i < 90; i += 1) step();
      const { x, y, r } = rim.onScreen;
      const at = (a: number): [number, number] => [
        x + r * 0.8 * Math.sin(a),
        y + r * 0.8 * Math.cos(a),
      ];
      const back = (Math.min(PER_TURN, count) / PER_TURN) * TAU;
      rim.take(...at(0));
      let least = count;
      for (let i = 1; i <= 100; i += 1) {
        rim.drag(...at((back * i) / 100));
        step();
        checks();
        least = Math.min(least, world.table.there);
      }
      expect(least).toBe(Math.max(0, count - PER_TURN));
      rim.letGo(0);
      for (let i = 0; i < 300; i += 1) {
        step();
        checks();
      }
      expect(world.table.there).toBe(count);
    },
  );

  it("nor a new one that is laid while the table is up", () => {
    const { world, top, step, table } = floor(7);
    top.raise(true, true);
    for (let i = 0; i < 90; i += 1) step();
    const { stones, tiles } = laid(12);
    world.lay(stones!, tiles);
    for (let i = 0; i < 60; i += 1) {
      step();
      for (const slab of world.slabs) under(slab, poseOf(slab), table());
    }
    expect(world.slabs.every((slab) => slab.here === 1)).toBe(true);
  });

  it("nor one that is on its way down when the table comes up", () => {
    const { world, top, step, table } = floor(7);
    const { stones, tiles } = laid(12);
    world.lay(stones!, tiles);
    for (let i = 0; i < 6; i += 1) step();
    top.raise(true, true);
    for (let i = 0; i < 60; i += 1) {
      step();
      for (const slab of world.slabs) under(slab, poseOf(slab), table());
    }
  });

  it("nor while all of them play, whether the table is down or somebody presses it", () => {
    for (const pressed of [Infinity, 30, 60, 90]) {
      const { world, top, step, table } = floor(25);
      const all = new Performance(25);
      const last = pressed === Infinity ? 300 : pressed + 60;
      for (let i = 0; i < last; i += 1) {
        if (i === pressed) {
          top.raise(true, true);
          all.stop();
        }
        all.step(1 / 60);
        step();
        if (pressed !== Infinity && i < pressed) continue;
        for (const slab of world.slabs) {
          const as = all.slab(slab.number - 1, top.up);
          under(slab, poseOf(slab, as.up, as.flip), table());
        }
      }
    }
  });
});
