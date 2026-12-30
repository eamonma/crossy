// @vitest-environment happy-dom
// Air hockey on the real floor, by the pointer, with a stand-in for what draws it: the ways in, the mallet under a hand,
// what is written down and when, and that nothing jumps. The iPhone's own where it has one (HockeyDoorTests.swift,
// FloorHockeyTests.swift).
import { Rink } from "@crossy/air-hockey";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scene } from "../painter";
import { ICE, placeOf } from "./geometry";
import { Match } from "./match";
import { painted } from "./painted.test-util";
import { makeFloor } from "./stage.test-util";
import type { TestFloor } from "./stage.test-util";

vi.mock("../painter", async () => {
  const { painted: to } = await import("./painted.test-util");
  return {
    Painter: class {
      undersides = { has: () => false };
      private kinds = new Set<string>();
      draw(scene: Scene) {
        to.scene = scene;
      }
      has = (kind: string) => this.kinds.has(kind);
      addFigure = ({ kind }: { kind: string }) => void this.kinds.add(kind);
      toneOf = () => [1, 1, 1];
      lay = vi.fn();
      dress = vi.fn();
      setTable = vi.fn();
      resize = vi.fn();
      readies = vi.fn();
      dispose = vi.fn();
    },
  };
});
vi.mock("../back/baker", () => ({
  Baker: class {
    ready = vi.fn();
    want = vi.fn();
    close = vi.fn();
  },
}));
vi.mock("../figures", () => ({
  spotOn: () => ({ x: 0, y: 0 }),
  loadFigure: (kind: string) => ({
    then: (does: (figure: { kind: string }) => void) => does({ kind }),
  }),
}));

let floor: TestFloor;
const open = (how: Parameters<typeof makeFloor>[0] = {}): TestFloor =>
  (floor = makeFloor(how));
beforeEach(() => {
  painted.scene = null;
  // The animal plays the same game every time. In one of eighty it ends a point just as a test waits for quiet, and a
  // new serve rightly gives the reader six seconds more.
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});
afterEach(() => {
  floor.close();
  vi.restoreAllMocks();
});
const door = () => floor.hockey.play.door;
const game = () => floor.hockey.play.game!;
/** The mallet is taken with a click, and the wall is up. */
function up(): void {
  const at = floor.mallet("near")!;
  floor.fire("pointerdown", at.x, at.y);
  floor.fire("pointerup", at.x, at.y);
  floor.run(1.1);
  expect(game().isUp).toBe(true);
}
/** Where a point of the rink is on the screen. */
function onScreen(x: number, y: number): { x: number; y: number } {
  const p = placeOf({ x, y });
  return floor.see([p.x, -p.y, ICE]);
}
/** Flicked about until the wall is whole. */
function closes(): void {
  let turn = 0.6;
  for (let k = 0; k < 60 && door().fence?.isWhole !== true; k += 1) {
    floor.flick(turn, 2600);
    floor.run(0.9);
    turn += 2.2;
  }
  expect(door().fence?.isWhole).toBe(true);
  floor.run(3);
}

describe("an animal brings two mallets", () => {
  it.each([
    [1440, 900, 12],
    [390, 844, 12],
    [820, 1180, 40],
    [1280, 520, 3],
  ])("after a flick, on %i by %i with %i puzzles", (w, h, count) => {
    open({ w, h, count });
    expect(floor.mallet("near")).toBeNull();
    floor.flick(0.7, 900);
    floor.run(8);
    expect(floor.told.found).toBe(1);
    expect(floor.rests(30)).toBe(true);
    const far = floor.hockey.play.poseOf("far")!;
    const bearer = door().bearer!;
    // Of three puzzles' animals none breaks the ice.
    expect(bearer.kind).toBe(count === 3 ? "closer" : "ice-breaker");
    expect(bearer.y).toBeLessThan(far.y);
    expect(Math.hypot(bearer.x - far.x, bearer.y - far.y)).toBeLessThan(
      far.size + 0.5,
    );
  });

  it("and not after a drag to a puzzle, where a hand slows down", () => {
    open();
    for (const slab of [3, 6, 9]) {
      const from = floor.glass();
      const to = floor.world.of(slab)!;
      const at = floor.see([to.x, -to.y, 0]);
      floor.fire("pointerdown", from.x, from.y - 4);
      for (let i = 1; i <= 24; i += 1) {
        floor.step(1 / 60);
        const t = i / 24;
        const e = t * t * (3 - 2 * t);
        floor.fire(
          "pointermove",
          from.x + (at.x - from.x) * e,
          from.y - 4 + (at.y - from.y) * e,
        );
      }
      floor.fire("pointerup", at.x, at.y - 4);
      floor.run(2);
    }
    floor.run(6);
    expect(door().mallets).toBeNull();
    expect(door().fence).toBeNull();
    expect(floor.told.found).toBe(0);
  });

  it("who goes with nothing that jumps", () => {
    open();
    floor.flick(0.7, 700);
    let was: Record<string, { x: number; y: number }> = {};
    let most = 0;
    floor.run(8, () => {
      const now: typeof was = {};
      for (const side of ["near", "far"] as const) {
        const at = floor.mallet(side);
        if (at === null) continue;
        now[side] = at;
        const before = was[side];
        if (before !== undefined)
          most = Math.max(most, Math.hypot(at.x - before.x, at.y - before.y));
      }
      was = now;
    });
    expect(door().mallets?.put).toEqual({ near: 1, far: 1 });
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(13);
  });

  it("and with less motion they are simply there, and no wall answers", () => {
    open({ still: true });
    floor.flick(0.1, 2600);
    const places = new Set<string>();
    floor.run(5, () => {
      const at = floor.hockey.play.poseOf("near");
      if (at !== null) places.add(`${at.x} ${at.y} ${at.z}`);
      expect(door().fence).toBeNull();
    });
    expect(places.size).toBe(1);
  });

  it("and they are there from then on, clear of the table, its chairs, every puzzle and the bell", () => {
    for (const [w, h] of [
      [390, 844],
      [1440, 900],
      [1280, 520],
    ] as const)
      for (const count of [1, 12, 40, 200]) {
        open({ w, h, count, isOut: true });
        for (const side of ["near", "far"] as const) {
          const m = floor.mallet(side)!;
          expect(m.r).toBeGreaterThan(17);
          expect(m.x > 24 && m.x < w - 24 && m.y > 30 && m.y < h - 60).toBe(
            true,
          );
          const pose = floor.hockey.play.poseOf(side)!;
          expect(floor.world.slabAt(pose.x, pose.y), `${w} ${count}`).toBe(
            null,
          );
          expect(floor.hockey.play.door.isMine(m.x, m.y - 10)).toBe(
            side === "near",
          );
        }
        if (w !== 1280 || count !== 200) floor.close();
      }
  });

  it("for a crew with no animal too", () => {
    open({ animals: 0 });
    floor.flick(0.7, 900);
    floor.run(6);
    expect(floor.mallet("far")).not.toBeNull();
    up();
    expect(floor.told.seen?.kind).toBeNull();
  });

  it("and to nobody who has turned it off, nor in the crew's page", () => {
    open({ isOn: false, isOut: true });
    for (let k = 0; k < 5; k += 1) {
      floor.flick(k, 2600);
      floor.run(1.5);
    }
    expect(floor.hockey.now()).toBeNull();
    floor.stage.setHockey(true, true);
    floor.run(1);
    expect(floor.mallet("near")).not.toBeNull();
    floor.stage.setFull(false);
    floor.run(1);
    expect(floor.hockey.now()).toBeNull();
    expect(painted.scene!.rink).toBeNull();
  });
});

describe("the wall answers", () => {
  it("where a flicked glass meets the edge of the window, a moment before it does, and sinks after", () => {
    open();
    floor.flick(0, 2600);
    let high = -1;
    floor.run(3, () => {
      const fence = door().fence;
      if (high < 0 && fence?.restsSince === null && fence.holds > 1)
        high = Math.max(...fence.heights);
    });
    expect(high).toBeGreaterThan(0.5);
    expect(door().fence!.share).toBeGreaterThan(0.03);
    floor.waits(10);
    floor.run(3);
    expect(door().fence).toBeNull();
  });

  it("and once whole it has the mallets at its ends and the glass before the reader's, and waits ten seconds", () => {
    for (const [w, h] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      open({ w, h });
      closes();
      const [near, far] = [floor.mallet("near")!, floor.mallet("far")!];
      const glass = floor.glass();
      expect(Math.abs(near.x - glass.x)).toBeLessThan(3);
      expect(near.y - glass.y).toBeGreaterThan(near.r + glass.r * 0.8);
      expect(far.y).toBeLessThan(h * 0.35);
      expect(floor.rests(3)).toBe(true);
      expect(floor.wakesAt()).toBeGreaterThan(5);
      expect(floor.wakesAt()).toBeLessThan(10.1);
      floor.waits(11);
      floor.run(3);
      expect(door().fence).toBeNull();
      // They stay where an animal had brought them, and otherwise go with the wall they came with.
      expect(floor.mallet("near") !== null).toBe(floor.told.found > 0);
      if (w === 390) floor.close();
    }
  });

  it("and becomes the rink's, with nothing that jumps, when the mallet is taken", () => {
    open();
    closes();
    const at = floor.mallet("near")!;
    const wall = () => {
      const { stands } = floor.hockey.now()!;
      const { s } = floor.see([stands.middle.x, -stands.middle.y, 0]);
      return { x: stands.half.x * s, y: stands.half.y * s };
    };
    floor.fire("pointerdown", at.x, at.y);
    floor.fire("pointerup", at.x, at.y);
    let was = wall();
    let most = 0;
    floor.run(1.2, () => {
      const now = wall();
      most = Math.max(most, Math.abs(now.x - was.x), Math.abs(now.y - was.y));
      was = now;
    });
    expect(game().isUp).toBe(true);
    expect(most).toBeLessThan(16);
    expect(was.y / was.x).toBeCloseTo(836 / 432, 2);
    expect(door().fence).toBeNull();
    // It goes down as the rink it is, and not as wide as the window again.
    floor.hockey.leave();
    floor.run(0.7, () => {
      const now = wall();
      expect(now.y / now.x).toBeCloseTo(836 / 432, 2);
    });
  });
});

describe("the mallet under a hand", () => {
  it("is taken by a click, a drag or a hold, and plays under the pointer from the first moment", () => {
    for (const how of ["click", "drag", "hold"] as const) {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      open({ isOut: true });
      const at = floor.mallet("near")!;
      floor.fire("pointerdown", at.x, at.y);
      if (how === "hold") vi.advanceTimersByTime(400);
      if (how === "drag") floor.fire("pointermove", at.x + 12, at.y);
      if (how === "click") floor.fire("pointerup", at.x, at.y);
      expect(floor.hockey.isOn, how).toBe(true);
      const to = onScreen(150, 640);
      let was = floor.mallet("near")!;
      floor.run(1.1, () => {
        const now = floor.mallet("near")!;
        expect(Math.hypot(now.x - was.x, now.y - was.y)).toBeLessThan(14);
        was = now;
      });
      floor.fire("pointermove", to.x, to.y);
      floor.step();
      const now = floor.mallet("near")!;
      const mine = onScreen(
        game().match.shown.mine.x,
        game().match.shown.mine.y,
      );
      expect(Math.hypot(now.x - mine.x, now.y - mine.y)).toBeLessThan(0.01);
      vi.useRealTimers();
      if (how !== "hold") floor.close();
    }
  });

  it("by mouse is right under it with no button held, and by touch 46 pixels ahead of the finger while that is down", () => {
    open({ isOut: true });
    up();
    const to = onScreen(120, 650);
    floor.fire("pointermove", to.x, to.y);
    floor.step();
    expect(game().match.shown.mine.x).toBeCloseTo(120, 0);
    expect(game().match.shown.mine.y).toBeCloseTo(650, 0);
    const touch = { id: 7, kind: "touch" };
    floor.fire("pointerdown", to.x + 100, to.y, touch);
    floor.step();
    const seen = floor.mallet("near")!;
    expect(seen.x).toBeCloseTo(to.x + 100, 0);
    expect(seen.y).toBeCloseTo(to.y - 46, 0);
    // A second finger moves nothing.
    floor.fire("pointerdown", to.x, to.y - 100, { id: 8, kind: "touch" });
    floor.step();
    expect(floor.mallet("near")!.x).toBeCloseTo(seen.x, 5);
  });

  it("keeps to its own half and inside the wall, wherever in the window the mouse is", () => {
    open({ isOut: true });
    up();
    for (const [x, y] of [
      [5, 5],
      [1430, 880],
      [720, 20],
      [40, 600],
    ] as const) {
      floor.fire("pointermove", x, y);
      floor.step();
      const { mine } = game().match.shown;
      expect(mine.y).toBeGreaterThanOrEqual(Rink.middle.y + 54 - 1e-6);
      expect(Rink.wall(mine).out).toBeLessThanOrEqual(-30 + 0.6);
    }
  });

  it("looks like a pointer only where it is not the mallet", () => {
    open({ isOut: true });
    up();
    const mine = onScreen(200, 640);
    floor.fire("pointermove", mine.x, mine.y);
    floor.run(0.05);
    expect(floor.canvas.style.cursor).toBe("none");
    floor.fire("pointermove", 60, 300);
    floor.run(0.05);
    expect(floor.canvas.style.cursor).toBe("default");
    floor.hockey.leave();
    expect(floor.canvas.style.cursor).toBe("");
  });

  it("stops everything six seconds after the mouse has left the window, and where it comes back it hits nothing on the way", () => {
    open({ isOut: true });
    up();
    // It lies far out in the reader's half, where only a hand would go for it.
    game().match.start({ x: 60, y: 600 }, { x: 3, y: 0 });
    floor.fire("pointerleave", 700, 899);
    expect(floor.rests(5.9)).toBe(false);
    expect(floor.rests(1)).toBe(true);
    const { score } = game().match;
    floor.waits(60);
    const back = onScreen(330, 700);
    floor.fire("pointermove", back.x, back.y);
    expect(floor.step()).toBe(true);
    expect(game().match.score).toEqual(score);
    expect(game().match.shown.mine.x).toBeCloseTo(330, 0);
  });

  it("is a hand's only while that moves: one that lies still for as long stops it too", () => {
    open({ isOut: true });
    up();
    const at = onScreen(300, 700);
    for (let k = 0; k < 20; k += 1) {
      game().match.start({ x: 60, y: 600 }, { x: 3, y: 0 });
      floor.fire("pointermove", at.x + (k % 2), at.y);
      floor.run(0.4);
    }
    expect(floor.rests(5.9)).toBe(false);
    expect(floor.rests(0.7)).toBe(true);
  });

  it("takes a wheel and leaves the page where it is", () => {
    open({ isOut: true });
    up();
    const { cam } = floor.view;
    const e = new Event("wheel", { bubbles: true, cancelable: true });
    Object.assign(e, { deltaY: 90, deltaMode: 0, clientX: 700, clientY: 400 });
    floor.host.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    floor.run(0.1);
    expect(floor.view.cam).toBe(cam);
  });
});

describe("the rink", () => {
  it("is the same and all in view in every window, with what is written over it or beside it", () => {
    for (const [w, h, beside] of [
      [390, 844, false],
      [375, 667, false],
      [820, 1180, false],
      [1440, 900, true],
      [1280, 520, true],
      [844, 390, true],
    ] as const) {
      open({ w, h, isOut: true });
      up();
      expect(floor.told.seen!.aside !== null, `${w}`).toBe(beside);
      const top = beside ? 0 : 50;
      for (const y of [Rink.top - 36, Rink.bottom + 36])
        for (const x of [-12, 444]) {
          const p = onScreen(x, y);
          expect(
            p.x > -1 && p.x < w + 1 && p.y > top && p.y < h,
            `${p.x} ${p.y} in ${w} ${h}`,
          ).toBe(true);
        }
      if (w !== 844) floor.close();
    }
  });

  it("is still all in view in a window made smaller in the middle of a match, which goes on", () => {
    open({ isOut: true });
    up();
    game().match.start({ x: 200, y: 300 }, { x: 100, y: -400 });
    const { match } = game();
    floor.stage.resize({
      ...{ w: 600, h: 500 },
      inset: { l: 12, r: 12, t: 92, b: 128 },
    });
    floor.fire("pointermove", 300, 400);
    floor.run(0.2);
    expect(game().match).toBe(match);
    const [top, foot] = [onScreen(216, -30), onScreen(216, 866)];
    expect(top.y).toBeGreaterThan(0);
    expect(foot.y).toBeLessThan(500);
    floor.hockey.leave();
    floor.run(1.5);
    expect(floor.view.cam).toEqual(floor.view.whole);
  });

  it("goes down and leaves the floor as it was, and nothing jumps on either way", () => {
    for (const still of [false, true]) {
      open({ isOut: true, still });
      const { cam } = floor.view;
      const [near, far] = [
        floor.hockey.play.poseOf("near"),
        floor.hockey.play.poseOf("far"),
      ];
      const { gem, table } = painted.scene!;
      const watch = (seconds: number): number => {
        let was = floor.glass();
        let [s, most] = [floor.view.cam.s, 0];
        floor.run(seconds, () => {
          const now = floor.glass();
          most = Math.max(most, Math.hypot(now.x - was.x, now.y - was.y));
          most = Math.max(most, Math.abs(floor.view.cam.s / s - 1) * 200);
          [was, s] = [now, floor.view.cam.s];
        });
        return most;
      };
      const at = floor.mallet("near")!;
      floor.fire("pointerdown", at.x, at.y);
      floor.fire("pointerup", at.x, at.y);
      const came = watch(1.2);
      floor.hockey.leave();
      expect(floor.told.seen).toBeNull();
      const went = watch(1.2);
      if (!still) expect(Math.max(came, went)).toBeLessThan(12);
      expect(floor.hockey.isOn).toBe(false);
      floor.run(5);
      expect(floor.view.cam).toEqual(cam);
      expect(floor.hockey.play.poseOf("near")).toEqual(near);
      expect(floor.hockey.play.poseOf("far")).toEqual(far);
      expect(painted.scene!.gem.pose.at[0]).toBeCloseTo(gem.pose.at[0], 3);
      expect(painted.scene!.gem.pose.k).toBeCloseTo(gem.pose.k, 3);
      expect(painted.scene!.table.k).toBeCloseTo(table.k, 3);
      expect(floor.rests()).toBe(true);
      if (!still) floor.close();
    }
  });

  it("draws nothing while the reader is to serve", () => {
    open({ isOut: true });
    up();
    expect(floor.rests(8)).toBe(true);
    expect(floor.step()).toBe(false);
  });

  it("has a light that comes with it and goes with it, evenly", () => {
    open({ isOut: true });
    const own = painted.scene!.light;
    let was = own;
    const watch = (): void =>
      floor.run(1.3, () => {
        const now = painted.scene!.light;
        const off = Math.hypot(...now.sun.map((v, i) => v - was.sun[i]!));
        expect(off).toBeLessThan(0.05);
        was = now;
      });
    const at = floor.mallet("near")!;
    floor.fire("pointerdown", at.x, at.y);
    floor.fire("pointerup", at.x, at.y);
    watch();
    expect(was.sun[2]).toBeGreaterThan(0.85);
    expect(painted.scene!.gem.lies).toBe(0);
    floor.hockey.leave();
    watch();
    floor.run(3);
    expect(painted.scene!.light.sun[2]).toBeCloseTo(own.sun[2], 4);
  });
});

describe("a match", () => {
  it("is told only when something of it changes, and not for each frame", () => {
    open({ isOut: true });
    up();
    const seen = floor.told.seen;
    expect(seen?.score).toEqual({ mine: 0, theirs: 0 });
    game().match.start({ x: 216, y: 300 }, { x: 40, y: -200 });
    floor.run(0.5);
    expect(floor.told.seen).toBe(seen);
    game().match.start({ x: 216, y: 30 }, { x: 0, y: -1500 });
    floor.run(0.2);
    expect(floor.told.seen?.score).toEqual({ mine: 1, theirs: 0 });
  });

  it("is written down when the page is hidden, and goes on from there", () => {
    open({ isOut: true });
    up();
    game().match.start({ x: 216, y: 30 }, { x: 0, y: -1500 });
    floor.run(0.3);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    // What still moves is the light of the goal.
    expect(floor.rests(1.5)).toBe(true);
    const kept = floor.told.kept.at(-1)!;
    expect(kept.match.score).toEqual({ mine: 1, theirs: 0 });
    const { kind } = game();
    floor.close();

    open({
      isOut: true,
      read: { kind, match: JSON.parse(JSON.stringify(kept.match)) as unknown },
    });
    up();
    expect(floor.told.seen).toMatchObject({
      kind,
      score: { mine: 1, theirs: 0 },
    });
  });

  it("is written down when the canvas is taken away, or the floor is left for the crew's page", () => {
    for (const how of ["lost", "left", "blurred"] as const) {
      open({ isOut: true });
      up();
      game().match.start({ x: 216, y: 300 }, { x: 0, y: 200 });
      floor.run(0.1);
      if (how === "lost")
        floor.canvas.dispatchEvent(new Event("webglcontextlost"));
      if (how === "left") floor.stage.setFull(false);
      if (how === "blurred") window.dispatchEvent(new Event("blur"));
      expect(floor.told.kept.at(-1)?.match.hasBegun, how).toBe(true);
      if (how === "left") expect(floor.hockey.isOn).toBe(false);
      if (how !== "blurred") floor.close();
    }
  });

  it("begins anew where what was kept cannot be read, or was against somebody who is no longer here", () => {
    const match = new Match("banker", 3);
    match.start({ x: 200, y: 300 }, { x: 0, y: 10 });
    for (const read of [
      { kind: "closer", match: { from: "another build" } },
      { kind: "wave", match: match.keep() },
    ]) {
      open({ isOut: true, read });
      up();
      expect(game().match.hasBegun).toBe(false);
      floor.close();
    }
    open();
  });

  it("is over with the way out, and nothing is kept of it", () => {
    open({ isOut: true });
    up();
    game().match.start({ x: 216, y: 300 }, { x: 0, y: 200 });
    floor.run(0.1);
    floor.hockey.leave();
    expect(floor.told.kept.at(-1)).toBeNull();
    floor.run(1.5);
    floor.close();
    expect(floor.told.kept.at(-1)).toBeNull();
  });

  it("that is won is kept once with how it ended", () => {
    open({ isOut: true });
    up();
    for (let k = 0; k < 5; k += 1) {
      game().match.start({ x: 216, y: 30 }, { x: 0, y: -1500 });
      floor.run(1.2);
    }
    expect(floor.told.ended).toEqual([
      { score: { mine: 5, theirs: 0 }, kind: "ice-breaker" },
    ]);
    expect(floor.told.seen?.hasWon).toBe(true);
    expect(floor.told.kept.at(-1)).toBeNull();
  });

  it("is with another animal once one is chosen between two points, and nothing is played while the menu is open", () => {
    open({ isOut: true });
    const chooser = document.createElement("button");
    floor.hockey.chooser = chooser;
    up();
    expect(chooser.style.visibility).toBe("visible");
    expect([...floor.hockey.players].sort()).toEqual([
      "can-opener",
      "closer",
      "ice-breaker",
      "sprinter",
    ]);
    game().match.start({ x: 216, y: 806 }, { x: 0, y: 1500 });
    floor.run(0.3);
    floor.hockey.menu(true);
    expect(floor.rests(1)).toBe(true);
    floor.hockey.seat("sprinter");
    floor.hockey.menu(false);
    floor.run(1.5);
    expect(floor.told.seen).toMatchObject({
      kind: "sprinter",
      score: { mine: 0, theirs: 0 },
    });
    game().match.start({ x: 216, y: 300 }, { x: 0, y: 200 });
    floor.step();
    expect(chooser.style.visibility).toBe("hidden");
  });

  it("comes up by itself for whoever asked for it, once an animal is there to play", () => {
    open({ full: false });
    floor.stage.playHockey();
    floor.run(1);
    expect(floor.hockey.isOn).toBe(false);
    floor.stage.setFull(true);
    floor.run(3.5);
    expect(game().isUp).toBe(true);
    expect(floor.told.seen?.kind).toBe("ice-breaker");
    expect(floor.told.found).toBe(1);
  });

  it("ends when the glass, lying still, is put back in its seat by a finger", () => {
    open({ isOut: true });
    up();
    const touch = { id: 3, kind: "touch" };
    const at = floor.glass();
    floor.fire("pointerdown", at.x, at.y, touch);
    const [mid, aside] = [onScreen(216, 418), onScreen(330, 560)];
    floor.fire("pointermove", aside.x, aside.y, touch);
    floor.fire("pointerup", aside.x, aside.y, touch);
    floor.run(1);
    expect(floor.hockey.isOn).toBe(true);
    expect(floor.glass().x).toBeCloseTo(at.x, 0);
    floor.fire("pointerdown", at.x, at.y, touch);
    floor.fire("pointermove", mid.x, mid.y, touch);
    floor.fire("pointerup", mid.x, mid.y, touch);
    floor.run(1.5);
    expect(floor.hockey.isOn).toBe(false);
  });
});
