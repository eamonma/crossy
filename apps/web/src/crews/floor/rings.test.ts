// @vitest-environment happy-dom
// The months of a floor: none at rest, one under a slow hand, and none for a hand that is about something else. On the
// real floor, by the pointer, with a stand-in for what draws it. The iPhone's own (FloorRingsTests.swift), and after
// those what a mouse and a window add.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Scene } from "./painter";
import { TAU } from "./math";
import { painted } from "./hockey/painted.test-util";
import { makeFloor } from "./hockey/stage.test-util";
import type { TestFloor } from "./hockey/stage.test-util";
import { NUMBERS, Rings, paceIn } from "./rings";

vi.mock("./painter", async () => {
  const { painted: to } = await import("./hockey/painted.test-util");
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
vi.mock("./back/baker", () => ({
  Baker: class {
    ready = vi.fn();
    want = vi.fn();
    close = vi.fn();
  },
}));
vi.mock("./figures", () => ({
  spotOn: () => ({ x: 0, y: 0 }),
  loadFigure: (kind: string) => ({
    then: (does: (figure: { kind: string }) => void) => does({ kind }),
  }),
}));

let floor: TestFloor;
afterEach(() => {
  floor.close();
  vi.restoreAllMocks();
});

const PHONE = { w: 390, h: 844, kind: "touch" };
const WINDOW = { w: 1440, h: 900, kind: "mouse" };
let kind = "touch";
/** So many puzzles, thirteen to a month, the last of them in the last month. The puzzle solved `late`th is of another. */
function open({
  each = 13,
  late = {} as Record<number, number>,
  isNew = false,
  on = PHONE,
  count = 40,
  ...how
}: Parameters<typeof makeFloor>[0] & {
  each?: number;
  late?: Record<number, number>;
  isNew?: boolean;
  on?: typeof PHONE;
} = {}): TestFloor {
  kind = on.kind;
  const { w, h } = on;
  floor = makeFloor({ w, h, count, animals: 0, isOn: false, isNew, ...how });
  floor.stage.setMonths(
    Array.from({ length: count }, (_, i) => late[i] ?? Math.floor(i / each)),
  );
  expect(floor.rests()).toBe(true);
  floor.told.months.splice(0);
  return floor;
}
const rings = (): Rings => floor.stage["rings"];
type Spot = { readonly x: number; readonly y: number };
/** The middle of the puzzle solved `i`th, from nought, on the screen. */
const at = (i: number): Spot => {
  const { x, y } = floor.world.of(i + 1)!;
  return floor.see([x, -y, 0]);
};
/** Where the pointer is. */
let hand: Spot = { x: 0, y: 0 };
let most = 0;
const watch = (): void => void (most = Math.max(most, rings().down));
const sees = (seconds: number): void => floor.run(seconds, watch);
function press(): void {
  hand = floor.glass();
  floor.fire("pointerdown", hand.x, hand.y, { kind });
}
/** It goes on in a straight line, at so many pixels a second, looked at 120 times in one. */
function goes(to: Spot, speed: number): void {
  const from = hand;
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  const n = Math.max(1, Math.trunc((far / speed) * 120));
  for (let i = 1; i <= n; i += 1) {
    hand = {
      x: from.x + ((to.x - from.x) * i) / n,
      y: from.y + ((to.y - from.y) * i) / n,
    };
    floor.fire("pointermove", hand.x, hand.y, { kind });
    floor.step();
    watch();
  }
}
/** A hand takes the glass there. The most of the light that went down on the way. */
function slide(to: Spot, speed: number): number {
  most = 0;
  press();
  goes(to, speed);
  return most;
}
const letGo = (): void => floor.fire("pointerup", hand.x, hand.y, { kind });
const WAY = { x: 1 / Math.hypot(1, 0.8), y: -0.8 / Math.hypot(1, 0.8) };
/** It is thrown at so many pixels a second. The most of the light that went down, on the way over the floor too. */
function thrown(speed: number, seconds = 0.16): number {
  const from = floor.glass();
  slide(
    {
      x: from.x + WAY.x * speed * seconds,
      y: from.y + WAY.y * speed * seconds,
    },
    speed,
  );
  letGo();
  sees(5);
  return most;
}
/** What light a puzzle has, against what it has at rest. */
const light = (i: number, dark = false): number => rings().light(i, dark);
const isAtRest = (count: number): boolean =>
  rings().month === null &&
  rings().down === 0 &&
  painted.scene!.month === null &&
  Array.from({ length: count }, (_, i) => i).every(
    (i) => light(i) === 1 && rings().own(i) === 0,
  );

describe("at rest", () => {
  it("at rest the floor is as it was", () => {
    for (const count of [3, 40, 200]) {
      open({ count });
      expect(isAtRest(count)).toBe(true);
      // The glass stands on a puzzle, and no hand is on it.
      const { x, y } = floor.world.of(count)!;
      floor.crystal.goTo(x, y);
      expect(floor.rests()).toBe(true);
      expect(isAtRest(count)).toBe(true);
      if (count !== 200) floor.close();
    }
  });
});

describe("a slow hand", () => {
  it.each([false, true])(
    "a slow crystal lets the lights down on every month but its own (by night: %s)",
    (dark) => {
      open({ count: 200 });
      floor.stage.dress({ dark } as never);
      slide(at(150), 100);
      floor.run(0.6);
      expect(rings().month).toBe(Math.floor(150 / 13));
      for (let i = 0; i < 200; i += 1)
        if (Math.floor(i / 13) === Math.floor(150 / 13))
          expect(light(i, dark)).toBeGreaterThanOrEqual(0.99);
        else expect(light(i, dark)).toBeLessThan(0.4);
      // The ground and the table with them.
      expect(painted.scene!.month!.ground).toBeLessThan(0.9);
    },
  );

  it("a hand that stops after a quick way has its month a moment later", () => {
    open();
    slide(at(20), 1400);
    expect(rings().month).toBeNull();
    floor.run(0.5);
    expect(rings().month).toBe(1);
    // And nothing is drawn while that hand keeps still.
    expect(floor.rests()).toBe(true);
    expect(rings().month).toBe(1);
    expect(rings().down).toBe(1);
  });

  it("going on the month changes, one at a time, and each is told", () => {
    open({ count: 200 });
    slide(at(190), 100);
    floor.run(0.5);
    const first = rings().month;
    goes(at(100), 100);
    floor.run(0.6);
    expect(rings().month).not.toBe(first);
    expect(rings().month).toBe(Math.floor(100 / 13));
    const { months } = floor.told;
    expect(months.length).toBeGreaterThan(1);
    expect(months.at(-1)).toBe(rings().month);
    for (const [i, month] of months.entries())
      expect(month).not.toBe(months[i - 1]);
  });

  it("a month that is only passed does not show", () => {
    // Two months lie side by side under a hand that goes over them quickly, and neither may flicker.
    open({ count: 200, each: 1 });
    slide(at(190), 100);
    floor.run(0.5);
    expect(rings().month).not.toBeNull();
    const [from, to] = [hand, at(180)];
    const seconds = Math.hypot(to.x - from.x, to.y - from.y) / 400;
    floor.told.months.splice(0);
    goes(to, 400);
    expect(floor.told.months.length).toBeLessThanOrEqual(
      seconds / NUMBERS.changes + 1,
    );
  });

  it("let go it leaves a moment after", () => {
    open();
    slide(at(20), 100);
    floor.run(0.5);
    letGo();
    floor.run(NUMBERS.lingers * 0.8);
    expect(rings().month).toBe(1);
    floor.run(0.2 + NUMBERS.goes * 2);
    expect(isAtRest(40)).toBe(true);
    expect(floor.rests()).toBe(true);
    expect(floor.told.months.at(-1)).toBeNull();
  });

  it("coming and going can be cut short", () => {
    open();
    slide(at(20), 1400);
    for (let i = 0; i < 200 && rings().month === null; i += 1) floor.step();
    floor.run(0.05);
    const half = rings().down;
    expect(half).toBeGreaterThan(0.2);
    expect(half).toBeLessThan(0.95);
    floor.crystal.letGo(40, 0, floor.stage["sizes"]());
    let last = half;
    floor.run(20 / 120, () => {
      // From where it was, and straight back.
      expect(rings().down).toBeLessThanOrEqual(last);
      last = rings().down;
    });
    expect(last).toBeLessThan(half * 0.4);
  });
});

describe("not for a throw, nor for anything else", () => {
  it.each([
    [40, 900, false, PHONE],
    [40, 2400, false, PHONE],
    [200, 900, true, PHONE],
    [200, 2400, true, PHONE],
    [40, 900, false, WINDOW],
    [40, 2400, true, WINDOW],
    [200, 900, true, WINDOW],
    [200, 900, true, { w: 2560, h: 1440, kind: "mouse" }],
  ])(
    "a quick throw shows nothing, of %i puzzles at %i pixels a second, nor to whoever is new (%s)",
    (count, speed, isNew, on) => {
      open({ count, isNew, on });
      expect(thrown(speed)).toBe(0);
      expect(floor.told.months).toEqual([]);
    },
  );

  it.each([
    [300, PHONE],
    [900, PHONE],
    [2200, PHONE],
    [440, WINDOW],
    [900, WINDOW],
    [2200, WINDOW],
  ])(
    "the way into air hockey shows nothing, flicked at %i pixels a second",
    (speed, on) => {
      open({ isOn: true, animals: 4, on, count: 12, each: 4 });
      // Off a puzzle: from the table a soft one only goes back to its seat.
      const nine = floor.world.of(9)!;
      floor.crystal.goTo(nine.x, nine.y);
      floor.rests();
      expect(thrown(speed, 0.14)).toBe(0);
      floor.rests(30);
      expect(floor.told.found).toBe(1);
      const mine = floor.mallet("near")!;
      floor.fire("pointerdown", mine.x, mine.y, { kind });
      floor.fire("pointerup", mine.x, mine.y, { kind });
      sees(2);
      expect(floor.hockey.isOn).toBe(true);
      expect(most).toBe(0);
    },
  );

  it("the lights are up before the wall is", () => {
    open({ isOn: true, isOut: true });
    slide(at(20), 100);
    floor.run(0.5);
    letGo();
    expect(rings().down).toBeCloseTo(1, 1);
    floor.stage.playHockey();
    const upAt = (): boolean => floor.hockey.play.game?.isUp === true;
    for (let i = 0; i < 1200 && !upAt(); i += 1) floor.step();
    expect(upAt()).toBe(true);
    expect(rings().down).toBe(0);
    expect(painted.scene!.month).toBeNull();
    expect(floor.told.months.at(-1)).toBeNull();
  });

  it("an animal being picked up brings no month", () => {
    open({ animals: 4 });
    // The one on the fifth puzzle, from a puzzle beside that.
    const its = floor.world.of(5)!;
    const from = floor.world.beside(its)!;
    floor.crystal.goTo(from.x, from.y);
    floor.rests();
    most = 0;
    press();
    const { rides: none } = floor.world.herd;
    expect(none).toBeNull();
    const to = at(4);
    for (let i = 0; i < 400 && floor.world.herd.rides === null; i += 1) {
      const far = Math.hypot(to.x - hand.x, to.y - hand.y);
      goes(
        far < 3
          ? to
          : {
              x: hand.x + ((to.x - hand.x) / far) * 2.75,
              y: hand.y + ((to.y - hand.y) / far) * 2.75,
            },
        330,
      );
    }
    const { rides } = floor.world.herd;
    expect(rides).not.toBeNull();
    while (rides!.high > 0) {
      floor.step();
      expect(rings().down).toBe(0);
    }
    expect(most).toBe(0);
    floor.run(0.8);
    // And then it is a hand that rests.
    expect(rings().down).toBeCloseTo(1, 1);
  });

  it("a puzzle taken up, or all playing, takes the month away", () => {
    open();
    slide(at(20), 100);
    floor.run(0.5);
    letGo();
    floor.stage.closer("g21");
    floor.run(0.5);
    expect(rings().down).toBe(0);
    floor.stage.closer(null);
    floor.rests();
    slide(at(20), 100);
    floor.run(0.5);
    expect(rings().month).toBe(1);
    letGo();
    floor.stage.playAll();
    floor.run(0.5);
    expect(rings().down).toBe(0);
    expect(rings().month).toBeNull();
  });

  it("a press is not a hand that rests", () => {
    open();
    const { x, y } = floor.world.of(21)!;
    floor.crystal.goTo(x, y);
    floor.rests();
    press();
    // A press is as long as four tenths of a second.
    floor.run(0.39);
    expect(rings().down).toBe(0);
    floor.run(0.4);
    expect(rings().month).toBe(1);
  });

  it("a throw after a short rest shows nothing", () => {
    for (const wait of [0.1, 0.25, 0.39]) {
      open();
      most = 0;
      press();
      sees(wait);
      goes({ x: hand.x + WAY.x * 180, y: hand.y + WAY.y * 180 }, 1200);
      letGo();
      sees(2);
      expect(most).toBe(0);
      if (wait !== 0.39) floor.close();
    }
  });
});

describe("the table", () => {
  /** A point of the rim, so far round from its nearest one to the left. */
  const rim = (angle: number): Spot => {
    const { x, y, r } = floor.stage["rim"].onScreen;
    return {
      x: x - Math.sin(angle) * r * 0.8,
      y: y + Math.cos(angle) * r * 0.8,
    };
  };
  const up = (): void => {
    floor.stage["top"].raise(true, true);
    floor.rests();
  };
  const takes = (): void => {
    hand = rim(0);
    floor.fire("pointerdown", hand.x, hand.y, { kind });
  };
  const turns = (angle: number): void => {
    hand = rim(angle);
    floor.fire("pointermove", hand.x, hand.y, { kind });
    floor.step();
    watch();
  };

  it.each([
    ["its middle", false, PHONE],
    ["its rim", true, PHONE],
    ["its middle", false, WINDOW],
    ["its rim", true, WINDOW],
  ])(
    "a hand on the table, or its rim, has the month that stands at (%s)",
    (_, isRim, on) => {
      open({ on });
      if (isRim) {
        up();
        takes();
      } else press();
      floor.run(0.7);
      expect(rings().month).toBe(3);
      // A press that long is a hold, and leaves when that does.
      letGo();
      floor.run(2);
      expect(rings().month).toBeNull();
    },
  );

  it("the rim turned back goes from month to month, and one thrown shows nothing", () => {
    open({ count: 36, each: 12 });
    up();
    takes();
    const seen: number[] = [];
    let angle = 0;
    for (let i = 0; i < 5 * 120; i += 1) {
      turns((angle -= 3 / 120));
      const { month } = rings();
      if (month !== null && month !== seen.at(-1)) seen.push(month);
    }
    // Each once, back in time.
    expect(seen).toEqual([2, 1, 0]);
    letGo();
    expect(floor.rests(60)).toBe(true);
    expect(isAtRest(36)).toBe(true);

    up();
    most = angle = 0;
    takes();
    for (let i = 0; i < 18; i += 1) turns((angle -= 18 / 120));
    letGo();
    expect(floor.world.table.speed).toBeLessThan(-0.5 * TAU);
    sees(5);
    expect(most).toBe(0);
  });
});

describe("which month", () => {
  it("one that joined late is of the month it was solved in, wherever it lies", () => {
    open({ late: { 37: 0 } });
    slide(at(39), 100);
    floor.run(0.6);
    // It lies among the last and is not one of them.
    expect(light(37)).toBeLessThan(0.4);
    letGo();
    floor.rests();
    slide(at(37), 100);
    floor.run(0.8);
    expect(rings().month).toBe(0);
    expect(light(2)).toBeGreaterThanOrEqual(0.99);
  });

  it("where every puzzle is of one month nothing is told apart", () => {
    open({ count: 3 });
    expect(slide(at(2), 100)).toBe(0);
    floor.run(1);
    expect(floor.told.months).toEqual([]);
    expect(isAtRest(3)).toBe(true);
    // And nothing waits to be drawn.
    expect(floor.rests()).toBe(true);
  });

  it("a puzzle whose page has not come is of none, and is of its own once that has", () => {
    open();
    const known = Array.from({ length: 40 }, (_, i) =>
      i < 26 ? null : Math.floor(i / 13),
    );
    floor.stage.setMonths(known);
    slide(at(39), 100);
    floor.run(0.6);
    expect(rings().month).toBe(3);
    expect(light(20)).toBeLessThan(0.4);
    // The others come while that month has the light, which stays as it is.
    floor.stage.setMonths(known.map((_, i) => Math.floor(i / 13)));
    floor.run(0.6);
    expect(rings().month).toBe(3);
    expect(rings().down).toBe(1);
  });
});

describe("without a hand", () => {
  it("a month can be shown without a hand, until there is one", () => {
    open();
    floor.stage.showMonth(1);
    // Said at once, for whoever goes on to the next with a key.
    expect(floor.told.months).toEqual([1]);
    expect(floor.rests()).toBe(true);
    expect(rings().month).toBe(1);
    expect(rings().down).toBe(1);
    expect(light(14)).toBeGreaterThanOrEqual(0.99);
    floor.run(3);
    expect(rings().month).toBe(1);
    floor.stage.closer("g15");
    floor.run(1);
    expect(rings().month).toBeNull();
    expect(rings().down).toBe(0);
    floor.stage.closer(null);
    floor.rests();
    expect(rings().down).toBe(0);
    expect(floor.told.months).toEqual([1, null]);
  });

  it("each of two asked for before a frame is drawn is said at once", () => {
    open();
    floor.stage.showMonth(3);
    floor.step();
    floor.stage.showMonth(2);
    floor.stage.showMonth(1);
    expect(floor.told.months).toEqual([3, 2, 1]);
    floor.stage.showMonth(null);
    expect(floor.told.months.at(-1)).toBeNull();
    floor.rests();
    expect(floor.told.months).toEqual([3, 2, 1, null]);
  });

  it("a mouse that is only over the floor shows none", () => {
    open({ on: WINDOW });
    for (const i of [39, 20, 5]) {
      const { x, y } = at(i);
      floor.fire("pointermove", x, y, { kind });
      sees(1.5);
    }
    expect(floor.told.months).toEqual([]);
    expect(rings().down).toBe(0);
  });
});

describe("less motion, and whoever is new", () => {
  it("with less motion only the light changes", () => {
    open({ still: true });
    slide(at(20), 100);
    floor.run(1);
    expect(rings().month).toBe(1);
    for (const slab of floor.world.slabs) expect(slab.z).toBeCloseTo(0, 3);
  });

  it("whoever is new sees a month sooner, and for longer, once", () => {
    open({ isNew: true });
    slide(at(30), 190);
    // Faster than a slow hand is for anybody else.
    expect(rings().month).not.toBeNull();
    letGo();
    floor.run(NUMBERS.lingers * 2);
    expect(rings().month).not.toBeNull();
    expect(floor.told.monthsSeen).toBe(0);
    expect(floor.rests()).toBe(true);
    expect(floor.told.monthsSeen).toBe(1);
    expect(rings().isNew).toBe(false);
    slide(at(20), 190);
    expect(rings().month).toBeNull();
  });
});

describe("a mouse in a window", () => {
  it("is as slow as the window is large, and a finger everywhere as on the phone", () => {
    expect(paceIn({ w: 390, h: 844 }, "mouse")).toBe(1);
    expect(paceIn({ w: 1440, h: 900 }, "mouse")).toBeCloseTo(1.45, 1);
    expect(paceIn({ w: 5120, h: 2880 }, "mouse")).toBe(2.4);
    expect(NUMBERS.slow * 2.4).toBeLessThan(420);
    for (const by of ["touch", "pen"])
      expect(paceIn({ w: 1440, h: 900 }, by)).toBe(1);
  });

  it("goes from puzzle to puzzle at the phone's own pace, and a finger as fast shows none", () => {
    for (const [by, shows] of [
      ["mouse", true],
      ["touch", false],
    ] as const) {
      open({ on: { ...WINDOW, kind: by } });
      slide(at(20), 195);
      expect(rings().month !== null).toBe(shows);
      if (shows) floor.close();
    }
  });

  it("keeps its month on the way to another, and loses it at once when it throws the glass", () => {
    open({ on: WINDOW });
    slide(at(39), 150);
    floor.run(0.4);
    goes(at(12), 700);
    expect(rings().down).toBeGreaterThan(0.95);
    goes({ x: hand.x + 90, y: hand.y - 90 }, 1200);
    letGo();
    floor.run(0.05);
    expect(rings().month).toBeNull();
  });
});
