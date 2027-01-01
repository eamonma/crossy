// Made-up hands for tests and labs, from vectors/hand. Nobody's own writing is ever one of these.
import { handPath } from "./parts/handPath";
import type { Hands } from "./hands";

/** `vectors/hand/outline.json`'s letter of three lines: an A. */
export const A_HAND = "AQMDX1VxAG5QccmBClmLA4EKWUyQD4HJoZXBTAJqkWGRl5Eljg";
/** Two points, straight down: an I. */
export const I_HAND = "AQECZYshQGbU0WA";
/** From a later version than this page knows. */
export const LATER_HAND = "AgEBgBABwA";

export const handsOf = (
  squares: Readonly<Record<number, string>>,
  color: string | null = null,
): Hands =>
  new Map(
    Object.entries(squares).map(([cell, text]) => [
      Number(cell),
      { text, path: handPath(text)!, color },
    ]),
  );
