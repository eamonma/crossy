// A lock keeps a letter as it is, so some changes do nothing (packages/studio). Doing nothing without
// a word looks broken: this says which lock was in the way, and which squares to unlock.
import { lockedSquares, locksInTheWay } from "../board";
import type { Command, StudioState } from "../contracts";
import { entryName, words } from "./words";

export interface Refusal {
  readonly text: string;
  /** Unlock these and the change can go in. */
  readonly unlock: readonly number[];
}

export function refusal(
  before: Pick<StudioState, "view" | "document">,
  after: Pick<StudioState, "document">,
  command: Command,
): Refusal | null {
  const { slices, entries } = before.view;
  const locked = lockedSquares(slices);
  const nothing = before.document === after.document;
  switch (command.type) {
    case "fill": {
      const stopped = command.squares.filter(
        (square, i) =>
          locked.has(square) &&
          slices.letters.get(square) !== command.values[i],
      );
      return nothing && stopped.length > 0
        ? { text: words.refused.letter, unlock: stopped }
        : null;
    }
    case "clear": {
      const stopped = command.squares.filter((square) => locked.has(square));
      if (!nothing || stopped.length === 0) return null;
      const alone = command.squares.length === 1;
      return {
        text: alone ? words.refused.letter : words.refused.cleared,
        unlock: stopped,
      };
    }
    case "addBlock": {
      const lockOn = (square: number): readonly number[] =>
        command.alone === true
          ? [square].filter((s) => locked.has(s))
          : [...locksInTheWay(slices, [square])];
      const stopped = command.squares.filter(
        (square) => lockOn(square).length > 0,
      );
      const [square] = stopped;
      if (square === undefined) return null;
      const unlock = [...new Set(stopped.flatMap(lockOn))].sort(
        (a, b) => a - b,
      );
      if (command.squares.length > 1)
        return { text: words.refused.some({ count: stopped.length }), unlock };
      if (locked.has(square)) return { text: words.refused.letter, unlock };
      const entry = entries.find((e) => e.squares.includes(unlock[0]!));
      return {
        text:
          entry === undefined
            ? words.refused.partner
            : words.refused.partnerIn({ entry: entryName(entry) }),
        unlock,
      };
    }
    default:
      return null;
  }
}
