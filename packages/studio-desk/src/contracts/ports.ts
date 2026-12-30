// What the desk is given, since it reads no clock and makes up nothing itself.
export interface Clock {
  /** The date, in milliseconds. */
  now(): number;
  /** Milliseconds since some moment. It never goes back. */
  elapsed(): number;
  /** Run this so many milliseconds from now. The returned function calls it off. */
  after(ms: number, run: () => void): () => void;
}
