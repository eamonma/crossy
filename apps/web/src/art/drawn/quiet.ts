// What a drawing may do under somebody's hands. While people solve, a colored square is somebody: the square you are
// on, your word, a friend, a square a check marked wrong. A drawing that colored whole squares as strongly would say
// those things where nobody is. So on the open squares it is a tint until the puzzle is solved: each square holds
// back until what shows is no farther from the plain square than QUIET, for every color alike. The black squares say
// nothing and are the maker's, as strong as they like, and after the last letter so is the whole board.
import { apart } from "@crossy/boards";
import type { Ground } from "../ground";
import { needOf, over } from "../veil";
import type { Need } from "./hold";

/** As `apart` measures it. */
export const QUIET = 0.04;

/** What a square holds back of a color while people solve: as much as its letter needs, and until it is a tint. */
export const whileSolving =
  ({ square, letter }: Ground): Need =>
  (under) => {
    const needs = needOf(under, square, letter);
    const isTint = (veil: number): boolean =>
      apart(over(square, veil, under), square) <= QUIET;
    if (isTint(needs)) return needs;
    let [low, high] = [needs, 1];
    for (let step = 0; step < 7; step += 1) {
      const middle = (low + high) / 2;
      if (isTint(middle)) high = middle;
      else low = middle;
    }
    return high;
  };
