// The letter in one square of a clue's row (clueView.ts): as it was written where it was written by hand, as the TV's
// board has it, and in print otherwise. A printed letter fades in as it lands and a hand arrives whole.
import { useHands } from "../../grid/hands";
import { HandLetter } from "../../grid/parts/HandLetter";
import { UNIT } from "../../grid/units";
import { RebusText } from "../../ui/RebusText";
import type { ClueSquare } from "./clueView";

export function ClueLetter({
  square: { cell, letter, pencil },
  ink = false,
}: {
  square: ClueSquare;
  /** The row is in somebody's colour, and so its letters are ink. */
  ink?: boolean;
}) {
  const hand = useHands().get(cell);
  if (letter === null) return null;
  if (hand === undefined)
    return (
      <span key={letter}>
        <RebusText value={letter} />
      </span>
    );
  return (
    <svg className="tv-sq-hand" viewBox={`0 0 ${UNIT} ${UNIT}`}>
      <HandLetter
        path={hand.path}
        value={letter}
        fill={pencil || ink ? "currentColor" : (hand.color ?? "currentColor")}
      />
    </svg>
  );
}
