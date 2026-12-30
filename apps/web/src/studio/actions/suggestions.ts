// What the Studio put in and nobody has accepted: letters and black squares together. The
// commands that keep it all or take it all out, for the grid or a selected area. One word is accepted
// by its letters alone, and holds the black squares that end it (packages/studio, `derive`).
import type { Command, GridSlices } from "../contracts";

/** The squares with a suggestion on them, all of them or those among some. */
export function suggestionsIn(
  { suggested, suggestedBlocks }: GridSlices,
  among?: readonly number[],
): number[] {
  const all = [...suggested, ...suggestedBlocks];
  if (among === undefined) return all;
  const wanted = new Set(among);
  return all.filter((square) => wanted.has(square));
}

/** Take suggestions out. Nothing that is the maker's can go with them. */
export const takeOut = (squares: readonly number[]): Command => ({
  type: "suggest",
  squares: [],
  values: [],
  blocks: [],
  replacing: squares,
});
