// The parts of three posters that the looks show. Each is a file of its own, cut from the poster at its own
// size, so a wait loads the ones it comes to and no more. What was left behind was left on purpose: the
// posters have search fields and crosswords painted on them, and beside the real ones a person could press
// the wrong thing.
//
// A picture is `w` wide as it was painted, and it is never drawn much larger (Crop.tsx). The widest have a
// smaller file for a phone. These load when they are first drawn, or before, if a look says it needs them.
import astronaut from "./art/astronaut.webp";
import books from "./art/books.webp";
import can from "./art/can.webp";
import canSmall from "./art/can-small.webp";
import car from "./art/car.webp";
import cart from "./art/cart.webp";
import cherub from "./art/cherub.webp";
import court from "./art/court.webp";
import fork from "./art/fork.webp";
import fountain from "./art/fountain.webp";
import harnessed from "./art/harnessed.webp";
import harnessedSmall from "./art/harnessed-small.webp";
import judge from "./art/judge.webp";
import jury from "./art/jury.webp";
import king from "./art/king.webp";
import lawyer from "./art/lawyer.webp";
import lawyerSmall from "./art/lawyer-small.webp";
import lid from "./art/lid.webp";
import lobster from "./art/lobster.webp";
import marlin from "./art/marlin.webp";
import muse from "./art/muse.webp";
import octopus from "./art/octopus.webp";
import shuttle from "./art/shuttle.webp";
import singer from "./art/singer.webp";
import solve from "./art/solve.webp";
import solveSmall from "./art/solve-small.webp";
import strongman from "./art/strongman.webp";
import sun from "./art/sun.webp";
import sunSmall from "./art/sun-small.webp";

interface Picture {
  readonly src: string;
  readonly w: number;
  readonly h: number;
  readonly small?: string;
}
const pictureOf = (
  src: string,
  w: number,
  h: number,
  small?: string,
): Picture => ({ src, w, h, ...(small !== undefined && { small }) });

export const PICTURES = {
  astronaut: pictureOf(astronaut, 385, 447),
  books: pictureOf(books, 290, 175),
  can: pictureOf(can, 785, 350, canSmall),
  car: pictureOf(car, 439, 177),
  cart: pictureOf(cart, 207, 375),
  cherub: pictureOf(cherub, 247, 265),
  court: pictureOf(court, 449, 640),
  fork: pictureOf(fork, 240, 425),
  fountain: pictureOf(fountain, 192, 330),
  harnessed: pictureOf(harnessed, 1122, 675, harnessedSmall),
  judge: pictureOf(judge, 374, 330),
  jury: pictureOf(jury, 449, 240),
  king: pictureOf(king, 275, 400),
  lawyer: pictureOf(lawyer, 640, 325, lawyerSmall),
  lid: pictureOf(lid, 285, 265),
  lobster: pictureOf(lobster, 325, 262),
  marlin: pictureOf(marlin, 345, 355),
  muse: pictureOf(muse, 350, 208),
  octopus: pictureOf(octopus, 310, 345),
  shuttle: pictureOf(shuttle, 307, 240),
  singer: pictureOf(singer, 350, 290),
  solve: pictureOf(solve, 985, 174, solveSmall),
  strongman: pictureOf(strongman, 320, 205),
  sun: pictureOf(sun, 640, 460, sunSmall),
} as const satisfies Record<string, Picture>;
export type PictureName = keyof typeof PICTURES;

/** The app's own line between a phone and a desk (styles.css). */
const DESK = "(min-width: 48rem)";
export function srcOf(name: PictureName): string {
  const { src, small }: Picture = PICTURES[name];
  const desk =
    typeof window.matchMedia !== "function" || window.matchMedia(DESK).matches;
  return desk ? src : (small ?? src);
}
/** For what a look needs before it is shown. */
export const srcsOf = (...names: PictureName[]): string[] => names.map(srcOf);
