// The one way a strip leaves the server (INV-6): what everybody may have while they solve, and what only a
// completed game tells. The first is made from the first board alone.
import type { ArtLayer, EndingPicture } from "@crossy/protocol";
import type {
  Board,
  Drawing,
  DrawnLayer,
  EndingStrip,
  Strip,
  Thing,
  ThingChange,
} from "@crossy/protocol/boards";
import { stepsTo, timed } from "./steps";
import { stillAt } from "./still";
import { boardAt, heldAt, isThere } from "./strip";
import type { Frame, ThingOn } from "./strip";

export interface Cut {
  /** The layers of `ClientPuzzle.art`. Null, and never an empty list, where the first board is plain. */
  readonly art: readonly (ArtLayer | DrawnLayer)[] | null;
  /** The whole strip. Null where nothing comes after the first board. */
  readonly ending: EndingStrip | null;
}

/** The frame of a drawing whose box was drawn in, so that it lies where it did. */
function frameOf(frame: Frame, was: Drawing["box"], is: Drawing["box"]): Frame {
  const [across, down] = [frame.w / was[2], frame.h / was[3]];
  const short = (v: number): number => Math.round(v * 1e4) / 1e4 || 0;
  return {
    x: short(frame.x + (is[0] - was[0]) * across),
    y: short(frame.y + (is[1] - was[1]) * down),
    w: short(is[2] * across),
    h: short(is[3] * down),
  };
}
function layerOf(thing: Thing, on: ThingOn): ArtLayer | DrawnLayer | null {
  if (on.strength <= 0) return null;
  const rest = {
    alt: on.alt,
    ...(thing.on && { on: thing.on }),
    ...(on.strength !== 1 && { strength: on.strength }),
  };
  if (thing.drawing === undefined)
    return { picture: thing.picture, frame: on.frame, ...rest };
  const still = on.colors && stillAt(thing.drawing, on.state, on.colors);
  return (
    still && {
      ...still,
      frame: frameOf(on.frame, thing.drawing.box, still.drawing.box),
      ...rest,
    }
  );
}
function artOf(strip: Strip): Cut["art"] {
  const art = strip.things.flatMap((thing) => {
    const on = heldAt(strip, thing, 0);
    const layer = isThere(on) ? layerOf(thing, on) : null;
    return layer ?? [];
  });
  return art.length > 0 ? art : null;
}

/** A maker's names for things stay with the maker. */
const ID = (i: number): string => String.fromCharCode(97 + i);
function endingOf(strip: Strip): EndingStrip | null {
  const comes = strip.boards.some((_, k) => stepsTo(strip, k).steps.length > 0);
  if (!comes) return null;
  const { things, boards } = timed(strip);
  const on = things.filter(({ id }) =>
    boards.some((_, k) =>
      boardAt(strip, k).things.some((one) => one.id === id),
    ),
  );
  const ids = new Map(on.map(({ id }, i) => [id, ID(i)]));
  const renamed = ({ things: of, ...board }: Board): Board => {
    const said = Object.entries(of ?? {}).flatMap(
      ([id, change]): [string, ThingChange][] =>
        ids.has(id) ? [[ids.get(id)!, change]] : [],
    );
    return said.length === 0
      ? board
      : { ...board, things: Object.fromEntries(said) };
  };
  return {
    things: on.map((thing): Thing<EndingPicture> => {
      const { id, on, over } = thing;
      const rest = {
        id: ids.get(id)!,
        ...(on && { on }),
        ...(over && { over }),
      };
      return thing.drawing === undefined
        ? { ...rest, picture: thing.picture as EndingPicture }
        : { ...rest, drawing: thing.drawing };
    }),
    boards: boards.map(renamed),
  } satisfies Strip<EndingPicture> as Strip<EndingPicture> as EndingStrip;
}

/** Within its limits (`overLimits`), which whoever calls this has seen to. */
export const cutStrip = (strip: Strip): Cut => ({
  art: artOf(strip),
  ending: endingOf(strip),
});
