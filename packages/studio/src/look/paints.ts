/** What a maker can paint a puzzle's squares with, whatever look it has. Kept in the puzzle by color, so a paint
 * that changes here changes no puzzle. */
export const PAINTS = {
  peach: "#ffc9a3",
  gold: "#f7c65b",
  orange: "#f08a3c",
  coral: "#e8604c",
  pink: "#f6afc0",
  blue: "#7cc5cc",
  green: "#8cbf4a",
  cream: "#fff3df",
  ink: "#1d1b18",
} as const;
export type PaintName = keyof typeof PAINTS;
