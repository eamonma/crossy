// The small marks the clue screens share: a clue's state as a shape, its difficulty, and the text
// of a clue with its italics. A shape always has its name beside it, seen or spoken.
import { Copy } from "@crossy/copy/studio";
import { ClueText } from "../../ui/ClueText";
import type { ClueState } from "./answers";
import { runsOf, plainText, type NumberLookup } from "./clueText";
import type { Clue } from "./model";

export const stateText = (state: ClueState): string =>
  Copy.studioClues.state[state];

export function StateMark({
  state,
  spoken = true,
}: {
  state: ClueState;
  /** Off where the state is written beside it. */
  spoken?: boolean;
}) {
  return (
    <span className="sc-state" data-state={state} title={stateText(state)}>
      {spoken && <span className="sr-only">{stateText(state)}</span>}
    </span>
  );
}

const LEVELS = ["easy", "medium", "hard"] as const;
export const difficultyText = (difficulty: 1 | 2 | 3): string =>
  Copy.studioClues.difficulty[LEVELS[difficulty - 1]!];

export function Difficulty({ value }: { value: 1 | 2 | 3 | undefined }) {
  if (value === undefined) return null;
  const name = difficultyText(value);
  return (
    <span className="sc-pips" title={name}>
      <span className="sr-only">{name}</span>
      {Array.from({ length: value }, (_, i) => (
        <i key={i} aria-hidden />
      ))}
    </span>
  );
}

export function ClueLine({
  clue,
  numbers,
}: {
  clue: Clue;
  numbers: NumberLookup;
}) {
  return (
    <ClueText
      clue={{
        text: plainText(clue.parts, numbers),
        runs: runsOf(clue.parts, numbers),
      }}
    />
  );
}
