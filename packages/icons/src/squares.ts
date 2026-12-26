// Crossy's own icons, the Squares set: drawn once here, 16 by 16, one colour. The web draws these
// paths as they are; `pnpm icons:gen` writes the iPhone's symbols and Android's drawables from them
// (files.ts), and squares.test.ts fails when a phone's copy differs.
//
// Each is one path of filled outlines, nonzero: a line is drawn as its outline and a hole runs
// anticlockwise, because an iPhone symbol can hold no strokes.

export type SquareName =
  "new" | "search" | "puzzles" | "slop" | "studio" | "rooms";

export const SQUARES: Readonly<Record<SquareName, string>> = {
  /** New game: three squares, and a plus where the fourth goes. */
  new: [
    "M3 2h3.4a1 1 0 0 1 1 1v3.4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z",
    "M9.6 2H13a1 1 0 0 1 1 1v3.4a1 1 0 0 1-1 1H9.6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z",
    "M3 8.6h3.4a1 1 0 0 1 1 1V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V9.6a1 1 0 0 1 1-1z",
    "M8.9 10.675h4.8a.625.625 0 0 1 0 1.25H8.9a.625.625 0 0 1 0-1.25z",
    "M11.925 8.9v4.8a.625.625 0 0 1-1.25 0V8.9a.625.625 0 0 1 1.25 0z",
  ].join(""),

  /** Search: one square of the board, held up on a handle. */
  search: [
    "M3.5 1.475h5.8a2.025 2.025 0 0 1 2.025 2.025v5.8a2.025 2.025 0 0 1-2.025 2.025H3.5A2.025 2.025 0 0 1 1.475 9.3V3.5A2.025 2.025 0 0 1 3.5 1.475z",
    "M3.5 2.725a.775.775 0 0 0-.775.775v5.8a.775.775 0 0 0 .775.775h5.8a.775.775 0 0 0 .775-.775V3.5a.775.775 0 0 0-.775-.775z",
    "M11.442 10.558l2.9 2.9a.625.625 0 0 1-.884.884l-2.9-2.9a.625.625 0 0 1 .884-.884z",
  ].join(""),

  /** Puzzles: a board, three squares of it black. */
  puzzles: [
    // The edge.
    "M3.3 1.375h9.4a1.925 1.925 0 0 1 1.925 1.925v9.4a1.925 1.925 0 0 1-1.925 1.925H3.3A1.925 1.925 0 0 1 1.375 12.7V3.3A1.925 1.925 0 0 1 3.3 1.375z",
    "M3.3 2.625a.675.675 0 0 0-.675.675v9.4a.675.675 0 0 0 .675.675h9.4a.675.675 0 0 0 .675-.675V3.3a.675.675 0 0 0-.675-.675z",
    // The lines between the squares.
    "M5.55 2h.9v12h-.9zM9.55 2h.9v12h-.9zM2 5.55h12v.9H2zM2 9.55h12v.9H2z",
    // The black squares.
    "M10 2h2.7A1.3 1.3 0 0 1 14 3.3V6h-4zM2 10h4v4H3.3A1.3 1.3 0 0 1 2 12.7zM6 6h4v4H6z",
  ].join(""),

  /** Slop: a black square that has melted. */
  slop: "M3.6 2h8.8a1.4 1.4 0 0 1 1.4 1.4v7.4a1.25 1.25 0 0 1-2.5 0v-.9a.8.8 0 0 0-1.6 0v3.3a1.45 1.45 0 0 1-2.9 0v-2.6a.75.75 0 0 0-1.5 0v.9a1.55 1.55 0 0 1-3.1 0V3.4A1.4 1.4 0 0 1 3.6 2z",

  /** The Studio: a black square with a pencil at work on it. */
  studio: [
    "M8.4 3h-5A1.4 1.4 0 0 0 2 4.4v8.2A1.4 1.4 0 0 0 3.4 14h8.2a1.4 1.4 0 0 0 1.4-1.4v-5l-4.1 4.1-4.6.2.2-4.9z",
    "M11.9 1.9a1 1 0 0 1 1.4 0l.8.8a1 1 0 0 1 0 1.4L8.3 9.9l-2.7.5.5-2.7z",
  ].join(""),

  /** Rooms: a black square with a roof and a door. */
  rooms:
    "M8.9 1.75l4.6 3.9a1.4 1.4 0 0 1 .5 1.07v5.88a1.4 1.4 0 0 1-1.4 1.4H10V9.8a.8.8 0 0 0-.8-.8H6.8a.8.8 0 0 0-.8.8V14H3.4A1.4 1.4 0 0 1 2 12.6V6.72a1.4 1.4 0 0 1 .5-1.07l4.6-3.9a1.4 1.4 0 0 1 1.8 0z",
};
