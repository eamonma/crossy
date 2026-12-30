// The Studio's two tools (design/studio/GRID.md section 8). One is active at a time, and it alone says
// what a gesture means. Both open the same menu.
import type { Gesture, Wants } from "../../grid/gestures";
import type { Tool as GridTool } from "../../grid/GridHost";
import type { Hit } from "../../grid/units";
import type { GridSlices, SessionState, StudioStore, Tool } from "../contracts";
import type { Stroke, StudioIntent } from "@crossy/studio-desk";

/** The menu has a key of its own, so a still mouse button does not open it. */
const WANTS: Wants = {
  tap: true,
  hold: "touch",
  drag: true,
  menu: true,
  hover: true,
};

/** The part of a square its number takes, in the square's units: room for three digits. */
const NUMBER = { right: 16, bottom: 12 };

/** What a tool reads as each gesture arrives. */
export interface ToolContext {
  readonly slices: GridSlices;
  readonly session: SessionState;
}
export type StudioTools = Readonly<Record<Tool, GridTool<StudioIntent>>>;

const tools = new WeakMap<StudioStore, StudioTools>();
/** The tools of an open puzzle: a stroke begun in one is remembered there. */
export function boardTools(studio: StudioStore): StudioTools {
  let made = tools.get(studio);
  if (made === undefined) {
    made = studioTools(() => ({
      slices: studio.read().view.slices,
      session: studio.session.read(),
    }));
    tools.set(studio, made);
  }
  return made;
}

function studioTools(read: () => ToolContext): StudioTools {
  /** The menu for the selected area when the pointer is in it, and for the one square when not. A
   * finger was held where there is no point to open it at. */
  const menu = (
    { square, u, v }: Hit,
    at: { x: number; y: number } | null,
  ): StudioIntent[] => {
    const { session, slices } = read();
    const { area } = session;
    if (slices.pattern.voids?.has(square) === true) return [];
    const touch = at === null && ({ touch: true } as const);
    if (
      area !== null &&
      area.squares.length > 1 &&
      area.squares.includes(square)
    )
      return [{ type: "openMenu", squares: area.squares, at, ...touch }];
    // A finger covers the whole corner, so only a pointer can mean the number.
    const onNumber =
      at !== null &&
      slices.structure.numbers.has(square) &&
      u < NUMBER.right &&
      v < NUMBER.bottom;
    return [
      { type: "move", to: square },
      {
        type: "openMenu",
        squares: [square],
        at,
        ...touch,
        ...(onNumber && { about: "number" as const }),
      },
    ];
  };

  const select = (g: Gesture): readonly StudioIntent[] => {
    const { area, cursor, selecting } = read().session;
    switch (g.type) {
      case "tap":
        return g.shift || selecting
          ? [
              {
                type: "selectArea",
                anchor: area?.anchor ?? cursor,
                focus: g.hit.square,
              },
            ]
          : [{ type: "placeCursor", square: g.hit.square }];
      case "armed": {
        // Show the finger what it holds, unless it holds an area already.
        const { square } = g.hit;
        return area?.squares.includes(square) === true
          ? []
          : [{ type: "selectArea", anchor: square, focus: square }];
      }
      case "dragMove":
        return [
          { type: "selectArea", anchor: g.from.square, focus: g.to.square },
        ];
      case "dragCancel":
        return [{ type: "clearArea" }];
      case "hold":
        return menu(g.hit, null);
      case "menu":
        return menu(g.hit, { x: g.x, y: g.y });
      default:
        return [];
    }
  };

  // The line being drawn. Its first square says whether the drag adds or takes out.
  let stroke: Stroke | null = null;
  const draw = (next: Stroke | null): StudioIntent[] => {
    stroke = next;
    return [{ type: "draw", stroke }];
  };
  const begin = (square: number) =>
    draw({
      adding: !read().slices.pattern.blocks.has(square),
      squares: [square],
    });
  const change = ({ adding, squares }: Stroke): StudioIntent => ({
    type: "run",
    command: { type: adding ? "addBlock" : "removeBlock", squares },
  });

  const blackSquares = (g: Gesture): readonly StudioIntent[] => {
    const { blocks } = read().slices.pattern;
    switch (g.type) {
      case "tap": {
        const { square } = g.hit;
        return [change({ adding: !blocks.has(square), squares: [square] })];
      }
      case "armed":
        return begin(g.hit.square);
      case "dragStart":
        return begin(g.from.square);
      case "dragMove": {
        if (stroke === null) return [];
        const { adding, squares } = stroke;
        const last = squares[squares.length - 1]!;
        const path = squaresBetween(read().slices.shape, last, g.to.square);
        return draw({ adding, squares: [...new Set([...squares, ...path])] });
      }
      case "dragEnd": {
        if (stroke === null) return [];
        const done = change(stroke);
        return [...draw(null), done];
      }
      case "dragCancel":
        return draw(null);
      case "hold":
        return [...draw(null), ...menu(g.hit, null)];
      case "menu":
        return [...draw(null), ...menu(g.hit, { x: g.x, y: g.y })];
      default:
        return [];
    }
  };

  return {
    select: { wants: WANTS, on: select },
    blackSquares: { wants: WANTS, on: blackSquares },
  };
}

/** The squares on a line between two, both ends included: a quick pointer skips some. */
export function squaresBetween(
  { cols }: { readonly cols: number },
  from: number,
  to: number,
): number[] {
  const across = (to % cols) - (from % cols);
  const down = Math.floor(to / cols) - Math.floor(from / cols);
  const steps = Math.max(Math.abs(across), Math.abs(down));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const share = steps === 0 ? 0 : i / steps;
    return from + Math.round(across * share) + Math.round(down * share) * cols;
  });
}
