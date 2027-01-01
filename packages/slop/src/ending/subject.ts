// What an ending is made from: the finished puzzle, and the words only where they may be read by everybody.
import { linePasses } from "@crossy/protocol";
import { unsaid } from "../given";
import type { Work } from "../work";

export interface Subject {
  /** Null when Slop turned them, or they are kept, or they name somebody. */
  readonly words: string | null;
  readonly title: string;
  readonly about: string | null;
  readonly rows: readonly string[];
  /** Across and then down, each from its first letter. */
  readonly answers: readonly {
    readonly letters: string;
    /** Row by row from 0. */
    readonly cells: readonly number[];
    readonly clue: string;
  }[];
  /** What no line of an ending may say. */
  readonly unsaid: readonly string[];
}

/**
 * Null for work that is no finished board. The rule for the words is the title's and a little more: an ending is
 * seen by everybody in the room, so words that one of them may not read are not given to whoever writes it. A
 * person who shows words that name somebody can keep them again later, and an ending is made once, so those are
 * never given at all.
 */
export function subjectOf(
  { words, kept }: { readonly words: string; readonly kept: boolean },
  work: Work,
): Subject | null {
  const { reading, board, picked, choices } = work;
  if (reading === null || board === null) return null;
  const mayRead =
    reading.verdict === "make" && reading.names.length === 0 && !kept;
  const secret = unsaid(work);
  const line = reading.idea;
  return {
    words: mayRead ? words : null,
    title: reading.title ?? "",
    about: line !== null && linePasses("idea", line, secret) ? line : null,
    rows: board.rows,
    answers: board.entries.map(({ id, letters, cells }) => ({
      letters,
      cells,
      clue:
        (
          choices.find(({ key }) => key === picked[id]) ??
          // A board whose clues were never chosen still has the writer's first.
          choices.find((choice) => choice.id === id && choice.rank === 0)
        )?.text ?? "",
    })),
    unsaid: secret,
  };
}
