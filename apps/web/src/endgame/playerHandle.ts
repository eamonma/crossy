// The endgame player's one door for code that drives it rather than a person: `player.handle`.
// It moves the player by rows and says where it is, and it reports what the person does as a
// Touch, classified by intent. It knows nothing else: no rooms, no network, no throttling.
//
// A row is an index into the player's `rows`, the same rows the log draws. `row` is the player's
// `currentRow()`: where the log is or is going, as a whole row.
//
//   seek(row, glide)   move to a row. glide true travels there as a step does; false lands at
//                      once. Play keeps running, or stays paused, except that seeking to the end
//                      row stops play at rest there.
//   play()             play from where the log stands (from the top on the end row). Playing
//                      already: nothing. With a word open, the log plays when the word closes.
//   pause()            pause, as the play button does. With a word open: take that back.
//   subscribe(fn)      fn(null) when row or state changed (play reports each row it passes, not
//                      each frame); fn(touch) when the person did something, before the fn(null)
//                      for what it changed. Returns a cancel.
//
// Calls through the handle never emit touches, so a player that follows someone never echoes
// them. Only the person's gestures do, each exactly one (the web's mapping):
//
//   press(row, state)    the play button and Space, a step button and a step key
//   scrub(row)           a drag or the wheel on the log: as it takes hold, then once per row it reaches
//   release(row, state)  the drag lifting, or the wheel settling
//   browse(row)          a tap on a sentence or end row (or its key), Down and Up
//   peekOpen             a word's view opening: a word row, a board tap, Enter, the clue list,
//                        the band's arrows
//   peekClose            the word's view closing
//
// Everything else is no touch: hover, reactions, speed, the hold, and anything inside an open
// word's view (its transport, its rows, its tape, moving to another word). `row` and `state` in a
// touch are where the player is once the touch has been applied.

export type PlayState = "playing" | "paused";

export type Touch =
  | { readonly kind: "press"; readonly row: number; readonly state: PlayState }
  | { readonly kind: "scrub"; readonly row: number }
  | {
      readonly kind: "release";
      readonly row: number;
      readonly state: PlayState;
    }
  | { readonly kind: "browse"; readonly row: number }
  | { readonly kind: "peekOpen" }
  | { readonly kind: "peekClose" };

/** Null when the row or the state changed; a Touch when the person did something. */
export type HandleListener = (touch: Touch | null) => void;

export interface PlayerHandle {
  seek(row: number, glide: boolean): void;
  play(): void;
  pause(): void;
  readonly row: number;
  readonly state: PlayState;
  subscribe(listener: HandleListener): () => void;
}
