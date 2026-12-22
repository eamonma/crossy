// The entries that share a square with the one in hand, and their clues. A list beside the page on
// a computer; a row of cards on a phone, where the definition is the first card.
import { Copy } from "@crossy/copy/studio";
import type { ReactNode } from "react";
import { CapsLabel, cx } from "../../ui/primitives";
import { recordOf, shownClue } from "./answers";
import { sharedWords } from "./checks";
import { ClueLine, StateMark } from "./marks";
import { useClueDesk } from "./useClueDesk";
import { entryTag } from "./warningText";
import "./clues.css";

const text = Copy.studioClues;

export function CrossingEntries({ cards = false }: { cards?: boolean }) {
  const { entries, answers, current } = useClueDesk();
  const entry = current === null ? undefined : entries[current];
  if (entry === undefined || current === null) return null;
  const shared = sharedWords(entries, answers, current);
  const rows = entry.crossings.map((index) => (
    <Crossing
      key={index}
      index={index}
      from={entry.squares}
      word={shared.get(index) ?? null}
      card={cards}
    />
  ));
  if (cards) return <>{rows}</>;
  return (
    <section aria-label={text.crossing.title}>
      <h3 className="m-0">
        <CapsLabel>{text.crossing.title}</CapsLabel>
      </h3>
      <ul className="m-0 mt-1 list-none p-0">{rows}</ul>
    </section>
  );
}

function Crossing({
  index,
  from,
  word,
  card,
}: {
  index: number;
  from: readonly number[];
  /** A word both clues use. */
  word: string | null;
  card: boolean;
}) {
  const { entries, answers, states, numbers, act } = useClueDesk();
  const entry = entries[index]!;
  const clue = shownClue(recordOf(answers, entry));
  const at = entry.squares.findIndex((square) => from.includes(square));
  const letters = [...entry.pattern];
  const body = (
    <button
      type="button"
      onClick={() => act.select(index)}
      className={cx(
        "sc-entry w-full rounded-3 px-2 py-2 text-left text-ui outline-none hover:bg-fill-quiet focus-visible:ring-2 focus-visible:ring-focus-ring",
        card && "h-full border border-border",
      )}
    >
      <StateMark state={states[index]!} />
      <span className="font-medium text-text tabular-nums">
        {entryTag(entry)}
      </span>
      <span className="min-w-0 truncate font-mono text-caption text-text-muted">
        {letters.slice(0, at)}
        <b className="font-semibold text-text">{letters[at]}</b>
        {letters.slice(at + 1)}
      </span>
      <span />
      <span
        className={cx(
          "sc-entry-clue",
          clue === null ? "text-text-muted" : "text-text",
        )}
      >
        {clue === null ? (
          text.noClueYet
        ) : (
          <ClueLine clue={clue} numbers={numbers} />
        )}
      </span>
      {word !== null && (
        <span className="sc-entry-clue text-caption text-text-accent">
          {text.crossing.shared({ word })}
        </span>
      )}
    </button>
  );
  return card ? <div className="sc-card">{body}</div> : <li>{body}</li>;
}

/** The phone's row: what the answer means, then its crossing entries. */
export function ContextCards({ definition }: { definition: ReactNode }) {
  return (
    <div className="sc-cards" role="group" aria-label={text.crossing.title}>
      <div className="sc-card">{definition}</div>
      <CrossingEntries cards />
    </div>
  );
}
