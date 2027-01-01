// The short piano piece that a room hears when its puzzle is finished: which notes, and when. The sound itself is
// in ../sounds, and whoever plays it starts `chords` with the piece and each note's own file at its time.
export { NOTES, readNotes } from "./notes";
export type { Grid, Note } from "./notes";

/** When the last chord lands, in milliseconds after the piece begins. */
export const LANDS_AT = 1660;
/** When all of it has rung out. */
export const LASTS = 5200;
