// The line about an ask once its reader goes on solving (design/solve/ASKING.md A25): whoever asked, and
// which clue, beside the reaction row where the line stood. Pressing it opens the line again.
import { Copy } from "@crossy/copy/web";
import { AskFaces } from "./AskFaces";
import type { Askable } from "./people";
import { wordTag } from "../flare/lines";
import type { Clue } from "../domain/types";
import { askedLine } from "./words";

export function SmallAsk({
  clue,
  people,
  names,
  more,
  onOpen,
}: {
  clue: Pick<Clue, "number" | "direction">;
  people: readonly Askable[];
  names: string;
  /** How many other clues it stands for. */
  more: number;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-ask-small
      className="ask-small"
      aria-label={askedLine(names, clue)}
      // The board keeps the keyboard.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onOpen}
    >
      <AskFaces people={people} px={20} />
      <span className="ask-small-tag">
        {wordTag(clue)}
        {more > 0 && (
          <span className="ask-small-more">
            {Copy.room.overflow({ count: more })}
          </span>
        )}
      </span>
    </button>
  );
}
