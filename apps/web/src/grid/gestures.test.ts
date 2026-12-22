// The pointer model, row by row of the table in design/studio/GRID.md section 8. Each case is a
// script of inputs; the clock is the "rest" step, which is the caller's one timer firing. Nothing
// here is a browser: the host's own test covers the events.
import { describe, expect, it } from "vitest";
import { IDLE, step } from "./gestures";
import type { Gesture, Input, PointerKind, State, Wants } from "./gestures";
import type { Hit } from "./units";

const hit = (square: number): Hit => ({
  square,
  col: square,
  row: 0,
  u: 18,
  v: 18,
});
/** Ten squares in a row, 10 pixels each. */
const at = (x: number): Hit | null =>
  x < 0 || x >= 100 ? null : hit(Math.floor(x / 10));

const NOTHING: Wants = {
  tap: false,
  hold: false,
  drag: false,
  menu: false,
  hover: false,
};
/** The Studio's wants, the solve board's, and a board that only previews and picks. */
const STUDIO: Wants = {
  tap: true,
  hold: "touch",
  drag: true,
  menu: true,
  hover: true,
};
const SOLVE: Wants = { ...NOTHING, tap: true, hold: "any" };
const STAGE: Wants = { ...NOTHING, tap: true, hover: true };

const down = (
  x: number,
  kind: PointerKind = "mouse",
  over: { id?: number; button?: number; shift?: boolean } = {},
): Input => ({
  type: "down",
  id: 1,
  kind,
  button: 0,
  shift: false,
  x,
  y: 5,
  hit: at(x),
  ...over,
});
const move = (x: number, kind: PointerKind = "mouse", id = 1): Input => ({
  type: "move",
  id,
  kind,
  x,
  y: 5,
  hit: at(x),
});
const up = (id = 1): Input => ({ type: "up", id });
const cancel = (id = 1): Input => ({ type: "cancel", id });
const rest: Input = { type: "timer" };
const menu = (
  x: number,
  kind: PointerKind = "mouse",
  shift = false,
): Input => ({
  type: "menu",
  kind,
  shift,
  x,
  y: 5,
  hit: at(x),
});
const leave: Input = { type: "leave" };

const say = (g: Gesture): string => {
  switch (g.type) {
    case "tap":
      return `tap ${g.hit.square}${g.shift ? " shift" : ""}`;
    case "armed":
    case "hold":
      return `${g.type} ${g.hit.square}`;
    case "menu":
      return `menu ${g.hit.square} at ${g.x},${g.y}`;
    case "dragStart":
      return `dragStart ${g.from.square}`;
    case "dragMove":
    case "dragEnd":
      return `${g.type} ${g.from.square} to ${g.to.square}`;
    case "dragCancel":
      return "dragCancel";
    case "hover":
      return `hover ${g.hit?.square ?? "off"}`;
  }
};

/** Run a script. A timer the machine never started does not fire. */
function play(wants: Wants, ...script: Input[]) {
  let state: State = IDLE;
  let armed = false;
  const said: string[] = [];
  const steps = [];
  for (const input of script) {
    if (input.type === "timer") {
      if (!armed) continue;
      armed = false;
    }
    const s = step(state, input, wants);
    state = s.state;
    if (s.timer !== undefined) armed = s.timer === "start";
    said.push(...s.out.map(say));
    steps.push(s);
  }
  return { said, steps, state, armed };
}
const says = (wants: Wants, ...script: Input[]) => play(wants, ...script).said;

const KINDS = ["mouse", "touch", "pen"] as const;
const FINGERS = ["touch", "pen"] as const;

describe("press and lift", () => {
  it.each(KINDS)("%s: inside the slop is a tap", (kind) => {
    expect(says(SOLVE, down(35, kind), move(37, kind), up())).toEqual([
      "tap 3",
    ]);
  });

  it("the slop is 4 pixels for a mouse, 6 for a pen and 8 for a finger", () => {
    const slops = { mouse: 4, pen: 6, touch: 8 };
    for (const kind of KINDS) {
      const s = slops[kind];
      expect(says(STAGE, down(31, kind), move(31 + s, kind), up())).toEqual([
        "tap 3",
      ]);
      expect(says(STAGE, down(31, kind), move(32 + s, kind), up())).toEqual([]);
    }
  });

  it("a tap carries Shift", () => {
    expect(says(STUDIO, down(35, "mouse", { shift: true }), up())).toEqual([
      "tap 3 shift",
    ]);
  });

  it("a press off the grid, and one with another button, are nothing", () => {
    expect(says(STUDIO, down(-5), up())).toEqual([]);
    expect(says(STUDIO, down(35, "mouse", { button: 1 }), up())).toEqual([]);
    expect(says(STUDIO, down(35, "mouse", { button: 2 }), up())).toEqual([]);
  });

  it("a press whose lift was lost does not block the next one", () => {
    expect(says(SOLVE, down(35), down(55), up())).toEqual(["tap 5"]);
  });
});

describe("press and move", () => {
  it.each(["mouse", "pen"] as const)(
    "%s drags at once when drags are wanted, and takes the pointer",
    (kind) => {
      const { said, steps } = play(
        STUDIO,
        down(35, kind),
        move(45, kind),
        move(46, kind),
        move(75, kind),
        up(),
      );
      expect(said).toEqual([
        "dragStart 3",
        "dragMove 3 to 4",
        "dragMove 3 to 7",
        "dragEnd 3 to 7",
      ]);
      expect(steps[1]!.capture).toBe(true);
    },
  );

  it("a finger scrolls the page: the press is spent and nothing is prevented", () => {
    const { said, steps } = play(
      STUDIO,
      down(35, "touch"),
      move(55, "touch"),
      rest,
      up(),
    );
    expect(said).toEqual([]);
    expect(steps.some((s) => s.prevent === true)).toBe(false);
  });

  it("a drag that leaves the grid keeps its last square", () => {
    expect(says(STUDIO, down(85), move(95), move(140), up())).toEqual([
      "dragStart 8",
      "dragMove 8 to 9",
      "dragEnd 8 to 9",
    ]);
  });

  it("with no drags wanted a moved press is spent", () => {
    const { said, steps } = play(SOLVE, down(35), move(55), up());
    expect(said).toEqual([]);
    expect(steps.some((s) => s.capture === true)).toBe(false);
  });
});

describe("a press that rests", () => {
  it.each(KINDS)(
    '%s: hold "any" fires at the rest, and the lift does nothing more',
    (kind) => {
      expect(says(SOLVE, down(35, kind), rest)).toEqual(["hold 3"]);
      expect(says(SOLVE, down(35, kind), rest, up())).toEqual(["hold 3"]);
    },
  );

  it('hold "touch" leaves a still mouse button alone', () => {
    const wants: Wants = { ...SOLVE, hold: "touch" };
    expect(says(wants, down(35), rest, up())).toEqual(["tap 3"]);
    expect(says(wants, down(35, "touch"), rest, up())).toEqual(["hold 3"]);
  });

  it.each(FINGERS)("%s: with drags wanted, resting arms it first", (kind) => {
    const armed = play(STUDIO, down(35, kind), rest);
    expect(armed.said).toEqual(["armed 3"]);
    expect(armed.steps.at(-1)!.capture).toBe(true);
    expect(says(STUDIO, down(35, kind), rest, up())).toEqual([
      "armed 3",
      "hold 3",
    ]);
    const dragged = play(STUDIO, down(35, kind), rest, move(55, kind), up());
    expect(dragged.said).toEqual([
      "armed 3",
      "dragStart 3",
      "dragMove 3 to 5",
      "dragEnd 3 to 5",
    ]);
    // Past the rest the page must hold still under the finger.
    expect(dragged.steps[2]!.prevent).toBe(true);
  });

  it("a mouse that rests is still a mouse: a move drags, a lift taps", () => {
    const wants: Wants = { ...STUDIO, hold: "any" };
    expect(says(wants, down(35), rest, up())).toEqual(["tap 3"]);
    expect(says(wants, down(35), rest, move(55), up())).toEqual([
      "dragStart 3",
      "dragMove 3 to 5",
      "dragEnd 3 to 5",
    ]);
  });

  it("a board that wants drags and no hold takes a long finger press as a tap", () => {
    const wants: Wants = { ...STUDIO, hold: false };
    expect(says(wants, down(35, "touch"), rest, up())).toEqual([
      "armed 3",
      "tap 3",
    ]);
  });
});

describe("the menu", () => {
  it("the secondary button asks for it, where it was pressed", () => {
    const { said, steps } = play(
      STUDIO,
      down(35, "mouse", { button: 2 }),
      menu(35),
    );
    expect(said).toEqual(["menu 3 at 35,5"]);
    expect(steps.at(-1)!.prevent).toBe(true);
  });

  it("Control and a click on a Mac is a menu, not a tap as well", () => {
    expect(says(STUDIO, down(35), menu(35), up())).toEqual(["menu 3 at 35,5"]);
  });

  it("over a drag it ends the drag", () => {
    expect(says(STUDIO, down(35), move(55), menu(55), up())).toEqual([
      "dragStart 3",
      "dragMove 3 to 5",
      "dragCancel",
      "menu 5 at 55,5",
    ]);
  });

  it.each(FINGERS)("%s: a long press's own menu event is swallowed", (kind) => {
    const before = play(STUDIO, down(35, kind), rest, menu(35, kind), up());
    expect(before.said).toEqual(["armed 3", "hold 3"]);
    expect(before.steps[2]!.prevent).toBe(true);
    // Some phones raise it before the rest is over.
    expect(says(STUDIO, down(35, kind), menu(35, kind), rest, up())).toEqual([
      "armed 3",
      "hold 3",
    ]);
  });

  it("a board that wants a hold and no menu suppresses the browser's, as solving does", () => {
    const { said, steps } = play(SOLVE, menu(35));
    expect(said).toEqual([]);
    expect(steps[0]!.prevent).toBe(true);
  });

  it("a board that wants neither leaves the browser's menu alone", () => {
    expect(play(STAGE, menu(35)).steps[0]!.prevent).toBeUndefined();
  });

  it("off the grid it is the browser's", () => {
    const { said, steps } = play(STUDIO, menu(-5));
    expect(said).toEqual([]);
    expect(steps[0]!.prevent).toBeUndefined();
  });
});

describe("hover", () => {
  it.each(["mouse", "pen"] as const)(
    "%s: once a square, and off when it leaves",
    (kind) => {
      expect(
        says(
          STAGE,
          move(35, kind),
          move(36, kind),
          move(45, kind),
          leave,
          leave,
        ),
      ).toEqual(["hover 3", "hover 4", "hover off"]);
    },
  );

  it("a finger does not hover", () => {
    expect(says(STAGE, move(35, "touch"))).toEqual([]);
  });

  it("a tap keeps the hover, and leaving afterwards still ends it", () => {
    expect(says(STAGE, move(35), down(35), up(), leave)).toEqual([
      "hover 3",
      "tap 3",
      "hover off",
    ]);
  });

  it("a drag ends it: what the pointer passes over is the drag's", () => {
    expect(says(STUDIO, move(35), down(35), move(55), up())).toEqual([
      "hover 3",
      "hover off",
      "dragStart 3",
      "dragMove 3 to 5",
      "dragEnd 3 to 5",
    ]);
  });
});

describe("a second pointer, and a cancel", () => {
  const second = (x: number) => down(x, "touch", { id: 2 });

  it("a second finger ends the gesture: a pinch is never a tap, a hold or a drag", () => {
    expect(says(STUDIO, down(35, "touch"), second(55), up(2), up(1))).toEqual(
      [],
    );
    expect(
      says(STUDIO, down(35, "touch"), second(55), rest, up(1), up(2)),
    ).toEqual([]);
    expect(says(STUDIO, down(35, "touch"), rest, second(55), up(1))).toEqual([
      "armed 3",
      "dragCancel",
    ]);
    expect(
      says(
        STUDIO,
        down(35, "touch"),
        rest,
        move(55, "touch"),
        second(75),
        move(65, "touch"),
        up(1),
      ),
    ).toEqual(["armed 3", "dragStart 3", "dragMove 3 to 5", "dragCancel"]);
  });

  it("the next press after a pinch works", () => {
    expect(
      says(
        STUDIO,
        down(35, "touch"),
        second(55),
        up(1),
        up(2),
        down(75, "touch"),
        up(),
      ),
    ).toEqual(["tap 7"]);
  });

  it("a mouse ignores one", () => {
    expect(says(STUDIO, down(35), second(55), up(2), up(1))).toEqual(["tap 3"]);
  });

  it.each(FINGERS)("%s: a cancel ends the press, and tells a drag", (kind) => {
    expect(says(STUDIO, down(35, kind), cancel(), rest)).toEqual([]);
    expect(
      says(STUDIO, down(35, kind), rest, move(55, kind), cancel()),
    ).toEqual(["armed 3", "dragStart 3", "dragMove 3 to 5", "dragCancel"]);
    expect(says(STUDIO, down(35, kind), rest, cancel())).toEqual([
      "armed 3",
      "dragCancel",
    ]);
  });
});

describe("opting in: what a board does not want is never armed", () => {
  it("no hold and no drag: no timer. A mouse that only drags: no timer", () => {
    for (const kind of KINDS)
      expect(play(STAGE, down(35, kind)).armed).toBe(false);
    expect(play(STUDIO, down(35)).armed).toBe(false);
    expect(play(STUDIO, down(35, "touch")).armed).toBe(true);
  });

  it("every path that ends a press stops its timer", () => {
    for (const end of [
      up(),
      cancel(),
      move(80, "touch"),
      down(5, "touch", { id: 2 }),
    ])
      expect(play(STUDIO, down(35, "touch"), end).armed).toBe(false);
  });

  it("a board that wants nothing hears nothing", () => {
    for (const kind of KINDS) {
      const { said, steps } = play(
        NOTHING,
        move(35, kind),
        down(35, kind),
        rest,
        move(75, kind),
        up(),
        down(35, kind),
        up(),
        menu(35, kind),
        leave,
      );
      expect(said).toEqual([]);
      expect(steps.some((s) => s.prevent === true || s.capture === true)).toBe(
        false,
      );
    }
  });
});
