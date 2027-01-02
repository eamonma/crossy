// The entries that share a square with the one in hand, and their clues. A list beside the page on
// a computer; a row of cards on a phone, where the definition is the first card.
import { Copy } from "@crossy/copy/studio";
import type { ReactNode } from "react";
import { cx } from "../../ui/primitives";
import { recordOf, sharedWords, shownClue } from "@crossy/clues";
import { ClueLine, StateMark } from "./marks";
import { useClueDesk } from "./useClueDesk";
import { tagOf as entryTag } from "@crossy/studio-desk";
import { ListRow, ListRowTag, ListRowText } from "@/components/ui/list-row";
import { SectionHead } from "../parts/Head";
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
      <SectionHead count={rows.length}>{text.crossing.title}</SectionHead>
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
  const mark = <StateMark state={states[index]!} />;
  const tag = <ListRowTag>{entryTag(entry)}</ListRowTag>;
  const pattern = (
    <span className="max-w-1/2 min-w-0 truncate font-mono text-caption text-text-muted">
      {letters.slice(0, at)}
      <b className="font-semibold text-text">{letters[at]}</b>
      {letters.slice(at + 1)}
    </span>
  );
  const says = (
    <span
      className={cx(
        "min-w-0 flex-1 truncate",
        clue === null ? "text-text-muted" : "text-text",
      )}
    >
      {clue === null ? (
        text.noClueYet
      ) : (
        <ClueLine clue={clue} numbers={numbers} />
      )}
    </span>
  );
  const shared = word === null ? null : text.crossing.shared({ word });
  const select = (): void => act.select(index);
  if (!card)
    return (
      <li>
        <ListRow onClick={select}>
          {mark}
          {tag}
          <ListRowText
            note={
              shared === null ? null : (
                <span className="text-(--warning-ink)">{shared}</span>
              )
            }
          >
            <span className="flex">{says}</span>
          </ListRowText>
          {pattern}
        </ListRow>
      </li>
    );
  return (
    <div className="sc-card">
      <button
        type="button"
        onClick={select}
        className="flex h-full w-full flex-col gap-0.5 rounded-3 bg-fill-quiet px-3 py-2 text-left text-ui outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <span className="flex items-baseline gap-2">
          {mark}
          {tag}
          {pattern}
        </span>
        <span className="flex">{says}</span>
        {shared !== null && (
          <span className="text-caption text-(--warning-ink)">{shared}</span>
        )}
      </button>
    </div>
  );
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
