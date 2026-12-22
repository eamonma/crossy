// Theme entries and black squares going into a scene, the same way in the first search and in a
// replay.
import type { Arrangement, BuildStory, SquareChange } from "./buildStory";
import type { Scene } from "./scene";

/** The entries are most of the way there before the black squares begin. */
const MOVE_MS = 420;
const TRY_MS = 420;
/** Black squares that are only being tried are gray. */
const TRIED_SHADE = 0.3;

export function sendAll(
  scene: Scene,
  { places }: Arrangement,
  lands: boolean,
): void {
  places.forEach((place, entry) =>
    scene.send(entry, place, { delay: entry * 70, lands }),
  );
}

/** One way of placing the entries, with the black squares that were tried round them. */
export function tryArrangement(
  scene: Scene,
  story: BuildStory,
  arrangement: Arrangement,
): void {
  scene.forget();
  scene.clearBlack();
  sendAll(scene, arrangement, false);
  scene.after(MOVE_MS * 0.6, () =>
    scene.blacken(arrangement.before, TRIED_SHADE, false),
  );
  spread(
    scene,
    story.squaresOf(arrangement),
    TRY_MS,
    (change) => {
      scene.blacken(change.added, TRIED_SHADE, false);
      scene.clear(change.removed);
    },
    MOVE_MS,
  );
}

/** The black squares of the grid that was found, in the order they went in for good. */
export const settleSquares = (
  scene: Scene,
  story: BuildStory,
  ms: number,
): void =>
  spread(scene, story.lasting(), ms, (squares) =>
    scene.blacken(squares, 1, true),
  );

/** The squares the theme entries stand on: their letters are on the cards. */
export function placedSquares({
  chosen,
  themeEntries,
  size,
}: BuildStory): Set<number> {
  const out = new Set<number>();
  chosen?.places.forEach(({ square, dir }, i) => {
    for (let k = 0; k < themeEntries[i]!.length; k++)
      out.add(square + k * (dir === "across" ? 1 : size));
  });
  return out;
}

/** Even times for a list of changes, the first at once and the last after `ms`. */
function spread<T extends SquareChange | readonly number[]>(
  scene: Scene,
  changes: readonly T[],
  ms: number,
  play: (change: T) => void,
  from = 0,
): void {
  changes.forEach((change, i) =>
    scene.after(from + (ms * i) / Math.max(1, changes.length - 1), () =>
      play(change),
    ),
  );
}
