// Prototype only (`?demo=reveal`). The shapes Glaze's tiles share between the clock (glaze.ts), the
// stage (moment.ts) and the drawing (Board.tsx, Porcelain.tsx), apart so the drawing imports no clock.

/** How a stage draws the deed's squares: flat light on the board, or porcelain tiles (glaze.ts). */
export type Tiles = "flat" | "glaze";

/** How Glaze's porcelain is made (Porcelain.tsx): Blender stills, or SVG gradients alone. */
export type Porcelain = "render" | "drawn";

export interface Tile {
  readonly cell: number;
  /** The tile's own opacity: up over the dimmed square with the deed, away in the gap. */
  readonly opacity: number;
  /** How far up out of the board, 0 flush to 1 up. Drawn by transform alone. */
  readonly lift: number;
  /** How far glazed, 0 bisque to 1 glazed. */
  readonly glaze: number;
  /** The glaze's colours: one person's, or a shared title's in equal bands. Empty while bisque. */
  readonly colors: readonly string[];
  /** A small hand-set turn while up, in degrees: the grid's own wobble. */
  readonly turn: number;
}
