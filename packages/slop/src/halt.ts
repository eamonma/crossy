import type { Because, Failure, Work } from "./work";

/** Why a step ends the whole. `kept` is what is still worth saving. */
export class Halt extends Error {
  override readonly name = "Halt";
  constructor(
    readonly why: Failure["why"],
    readonly because: Because,
    readonly kept: Partial<Work> = {},
  ) {
    // A code only, since an error's message can reach a log (INV-S11).
    super(because);
  }
}
export const halt = (
  why: Failure["why"],
  because: Because,
  kept?: Partial<Work>,
): Halt => new Halt(why, because, kept);
