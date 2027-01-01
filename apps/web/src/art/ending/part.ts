/**
 * Whatever plays by the show's clock. When it begins, what waits for it, the way out of it, less motion, Plain grid
 * and the TV's time are the show's, alike for every kind. A kind is read in `readEnding`, made ready in `open`, has
 * a field of the view for whoever draws it, and says the rest here.
 */
export interface EndingPart {
  readonly moves: boolean;
  readonly length: number;
  readonly done: boolean;
  /** How long it stays once it has played, the first time or `again`. */
  tail(again: boolean): number;
  /** What is said of it to whoever cannot see it, in order. Null for a part its maker did not describe. */
  readonly words: readonly (string | null)[];
  /** To its first moment, once that can be drawn, or to its last and nothing before. */
  rewind(): Promise<void>;
  hold(): Promise<void>;
  /** As it stands `ms` into the play. True when what is seen changed. */
  tick(ms: number, now: number): boolean;
  close(): void;
}
