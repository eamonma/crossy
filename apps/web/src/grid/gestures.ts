// One pointer model for mouse, touch and pen (design/studio/GRID.md section 8): tap, hold, drag, menu
// and hover. A board says which of them it wants, and nothing else is armed: with no hold and no drag
// there is no timer, with no drag there is no pointer capture and a finger scrolls the page as ever.
// Pure: events and the clock arrive as data, and the caller (GridHost) owns the one timer.
import type { Hit } from "./units";

export type PointerKind = "mouse" | "touch" | "pen";

/** What a board does with a pointer. */
export interface Wants {
  readonly tap: boolean;
  /** A press that rests HOLD_MS. "touch" leaves a still mouse button alone. */
  readonly hold: false | "touch" | "any";
  /** Press and move. A mouse drags at once; a finger or a pen that has rested drags, and a finger
   * that has not is scrolling. */
  readonly drag: boolean;
  /** The secondary button. */
  readonly menu: boolean;
  readonly hover: boolean;
}

export type Gesture =
  | { type: "tap"; hit: Hit; shift: boolean }
  /** A press that has rested and may still become a drag. It ends in one of these: a drag, a hold,
   * a dragCancel, or a tap where no hold is wanted. */
  | { type: "armed"; hit: Hit }
  | { type: "hold"; hit: Hit }
  /** `x` and `y` are where on screen, for the menu to open at. */
  | { type: "menu"; hit: Hit; x: number; y: number }
  | { type: "dragStart"; from: Hit }
  /** Once a square. */
  | { type: "dragMove"; from: Hit; to: Hit }
  | { type: "dragEnd"; from: Hit; to: Hit }
  | { type: "dragCancel" }
  /** Once a square; null when the pointer leaves the grid. */
  | { type: "hover"; hit: Hit | null };

/** How long a press rests to be a hold: the platforms' long press, near enough. */
export const HOLD_MS = 450;
/** How far a press may drift, in CSS pixels, and still be a tap or a hold. */
export const SLOP_PX = { mouse: 4, pen: 6, touch: 8 } as const;

type Point = { readonly x: number; readonly y: number };

export type Input =
  | ({
      type: "down";
      id: number;
      kind: PointerKind;
      button: number;
      shift: boolean;
      hit: Hit | null;
    } & Point)
  | ({ type: "move"; id: number; kind: PointerKind; hit: Hit | null } & Point)
  | { type: "up"; id: number }
  | { type: "cancel"; id: number }
  /** The pointer left the grid. */
  | { type: "leave" }
  /** The caller's timer. */
  | { type: "timer" }
  | ({
      type: "menu";
      kind: PointerKind;
      shift: boolean;
      hit: Hit | null;
    } & Point);

interface Press extends Point {
  /** down: may still be anything. rested: held, and may still drag. spent: over, waiting for its
   * lift. */
  readonly at: "down" | "rested" | "dragging" | "spent";
  readonly id: number;
  readonly kind: PointerKind;
  readonly shift: boolean;
  readonly from: Hit;
  readonly to: Hit;
}

export interface State {
  /** The square the pointer is over, as last reported. */
  readonly hover: number | null;
  readonly press: Press | null;
}
export const IDLE: State = { hover: null, press: null };

export interface Step {
  readonly state: State;
  readonly out: readonly Gesture[];
  /** What to do with the one timer. */
  readonly timer?: "start" | "stop";
  /** Capture the pressing pointer, so a drag that leaves the grid keeps reporting. */
  readonly capture?: true;
  /** Prevent the default of the event that produced this step. */
  readonly prevent?: true;
}

const still = (state: State): Step => ({ state, out: [] });

export function step(state: State, input: Input, wants: Wants): Step {
  const { press } = state;
  switch (input.type) {
    case "down": {
      if (press !== null && press.id !== input.id)
        // A second finger is a pinch, never a tap. A mouse has no second pointer of its own.
        return press.kind === "mouse" ? still(state) : end(state, "spent");
      if (input.button !== 0 || input.hit === null) return still(state);
      const { id, kind, shift, x, y, hit } = input;
      const rests =
        kind === "mouse"
          ? wants.hold === "any" && !wants.drag
          : wants.hold !== false || wants.drag;
      return {
        state: {
          ...state,
          press: { at: "down", id, kind, shift, x, y, from: hit, to: hit },
        },
        // A press still standing here lost its lift; a drag of it is over.
        out: press?.at === "dragging" ? [{ type: "dragCancel" }] : [],
        timer: rests ? "start" : "stop",
      };
    }

    case "move": {
      if (press === null) {
        if (!wants.hover || input.kind === "touch") return still(state);
        const square = input.hit?.square ?? null;
        if (square === state.hover) return still(state);
        return {
          state: { ...state, hover: square },
          out: [{ type: "hover", hit: input.hit }],
        };
      }
      if (press.id !== input.id) return still(state);
      const to = input.hit ?? press.to;
      if (press.at === "down") {
        const drift = Math.hypot(input.x - press.x, input.y - press.y);
        if (drift <= SLOP_PX[press.kind]) return still(state);
        return wants.drag && press.kind !== "touch"
          ? { ...drag(state, press, to), timer: "stop" }
          : end(state, "spent");
      }
      // Past the rest the page must hold still under the finger, whatever square it is on.
      if (press.at === "spent") return still(state);
      if (to.square === press.to.square)
        return { ...still(state), prevent: true };
      return { ...drag(state, press, to), prevent: true };
    }

    case "timer": {
      if (press?.at !== "down") return still(state);
      if (wants.drag)
        return {
          state: { ...state, press: { ...press, at: "rested" } },
          out: [{ type: "armed", hit: press.from }],
          capture: true,
        };
      return {
        state: { ...state, press: { ...press, at: "spent" } },
        out: [{ type: "hold", hit: press.from }],
      };
    }

    case "up": {
      if (press === null || press.id !== input.id) return still(state);
      return {
        state: { ...state, press: null },
        out: lift(press, wants),
        timer: "stop",
      };
    }

    case "cancel":
      return press === null || press.id !== input.id
        ? still(state)
        : end(state, null);

    case "leave":
      return state.hover === null
        ? still(state)
        : {
            state: { ...state, hover: null },
            out: [{ type: "hover", hit: null }],
          };

    case "menu": {
      // Shift is a person asking for the browser's own menu where the board has one.
      if (wants.menu && input.shift && input.kind === "mouse")
        return still(state);
      if (input.kind !== "mouse" || !wants.menu)
        // A finger's long press raises this on some phones, and the hold already speaks for it.
        return wants.menu || wants.hold !== false
          ? { ...still(state), prevent: true }
          : still(state);
      if (input.hit === null) return still(state);
      const ended = end(state, null);
      const { hit, x, y } = input;
      return {
        ...ended,
        out: [...ended.out, { type: "menu", hit, x, y }],
        prevent: true,
      };
    }
  }
}

/** Move a drag to `to`, starting it if this is its first square. */
function drag(state: State, press: Press, to: Hit): Step {
  const { from } = press;
  const out: Gesture[] = [];
  if (press.at !== "dragging") {
    // What the pointer passes over now is the drag's, not a hover's.
    if (state.hover !== null) out.push({ type: "hover", hit: null });
    out.push({ type: "dragStart", from });
  }
  out.push({ type: "dragMove", from, to });
  return {
    state: { hover: null, press: { ...press, at: "dragging", to } },
    out,
    capture: true,
  };
}

/** What a press was, once its pointer lifts. */
function lift(press: Press, wants: Wants): Gesture[] {
  const { from: hit, to, shift } = press;
  const tap: Gesture[] = wants.tap ? [{ type: "tap", hit, shift }] : [];
  switch (press.at) {
    case "down":
      return tap;
    case "rested":
      return wants.hold === false ? tap : [{ type: "hold", hit }];
    case "dragging":
      return [{ type: "dragEnd", from: hit, to }];
    case "spent":
      return [];
  }
}

/** End the press with nothing to show for it: its lift is still to come ("spent") or is not. */
function end(state: State, left: "spent" | null): Step {
  const { press } = state;
  if (press === null) return still(state);
  return {
    state: { ...state, press: left === null ? null : { ...press, at: left } },
    out:
      press.at === "dragging" || press.at === "rested"
        ? [{ type: "dragCancel" }]
        : [],
    timer: "stop",
  };
}
