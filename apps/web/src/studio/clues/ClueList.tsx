// Every entry and its clue, in the order the maker works in, with what is left to do over it.
import { memo, useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Copy as Shared } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { ListRow, ListRowTag } from "@/components/ui/list-row";
import { Segmented } from "@/components/ui/segmented";
import { cx } from "../../ui/primitives";
import { hasText, offeredClue, recordOf, shownClue } from "@crossy/clues";
import type {
  Clue,
  ClueState,
  EntryView,
  Letters,
  NumberLookup,
} from "@crossy/clues";
import {
  CLUE_ORDERS,
  cluesHeading,
  offersFrom,
  tagOf as entryTag,
} from "@crossy/studio-desk";
import type { ClueCounts, GroupId } from "@crossy/studio-desk";
import { ClueLine, Difficulty, stateText, StateMark } from "./marks";
import { useClueDesk } from "./useClueDesk";
import { PanelHead, SectionHead } from "../parts/Head";
import "./clues.css";

const text = Copy.studioClues;

const groupTitle = (id: GroupId): string => {
  if (id === "across" || id === "down")
    return Shared.solve.direction.name({ direction: id });
  if (id === "theme" || id === "rest") return text.list.group[id];
  return stateText(id);
};

/** "3 clues with warnings · 10 drafts", without the zeros. */
export function countsText(counts: ClueCounts): string {
  return [
    counts.warning > 0 && text.list.warnings({ count: counts.warning }),
    counts.draft > 0 && text.list.drafts({ count: counts.draft }),
    counts.notFilled > 0 && text.list.notFilled({ count: counts.notFilled }),
  ]
    .filter((part) => part !== false)
    .join(" · ");
}

export function ClueList({
  onSelect,
  foot,
}: {
  /** Under the list. */
  foot?: ReactNode;
  /** After an entry is picked: the phone's sheet closes. */
  onSelect?: () => void;
}) {
  const desk = useClueDesk();
  const { entries, answers, groups, states, counts, numbers, current, act } =
    desk;
  const list = useRef<HTMLDivElement>(null);
  const savedFor = entries.filter((entry) => {
    const record = recordOf(answers, entry);
    return (
      entry.letters !== null &&
      !record?.clues.some(hasText) &&
      offersFrom(desk.book, entry.letters, record).length > 0
    );
  }).length;

  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView?.({ block: "nearest" });
  }, [current, desk.order]);

  function select(index: number): void {
    act.select(index);
    onSelect?.();
  }
  function onKeyDown(event: React.KeyboardEvent): void {
    const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (by === 0 || current === null) return;
    event.preventDefault();
    act.step(by);
    // The row that is now current takes the focus, once it has drawn.
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>('[aria-current="true"]')
        ?.focus(),
    );
  }

  return (
    <section
      aria-label={text.list.label}
      className="flex h-full min-h-0 flex-col"
    >
      <header className="flex flex-col gap-3 px-4 pt-4 pb-3">
        <PanelHead
          fact={text.list.final({ final: counts.final, total: counts.total })}
        >
          {cluesHeading(counts)}
        </PanelHead>
        {counts.notFilled === counts.total ? (
          <p className="m-0 text-ui text-text-muted">
            {text.list.nothingFilled}
          </p>
        ) : (
          <>
            <div className="sc-ticks" aria-hidden>
              {groups.flatMap((group) =>
                group.entries.map((i) => (
                  <i
                    key={i}
                    data-state={states[i]}
                    data-current={i === current || undefined}
                  />
                )),
              )}
            </div>
            <p className="m-0 min-h-4 text-caption text-text-muted">
              {countsText(counts)}
            </p>
          </>
        )}
        {savedFor > 0 && desk.editable && (
          <p className="m-0 flex flex-wrap items-baseline gap-x-2 rounded-3 bg-fill-gold px-3 py-2 text-caption text-text">
            {text.list.offer({ count: savedFor })}
            <Button variant="quietLink" onClick={act.addAllSaved}>
              {text.list.useSaved({ count: savedFor })}
            </Button>
          </p>
        )}
        <Segmented
          ariaLabel={text.list.order}
          value={desk.order}
          options={CLUE_ORDERS.map((order) => ({
            value: order,
            label: text.list.orders[order],
          }))}
          onChange={act.setOrder}
        />
      </header>
      <div
        ref={list}
        onKeyDown={onKeyDown}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4"
      >
        {groups.map((group) => (
          <section key={group.id} aria-label={groupTitle(group.id)}>
            <div className="sticky top-0 z-10 bg-panel py-1">
              <SectionHead count={group.entries.length}>
                {groupTitle(group.id)}
              </SectionHead>
            </div>
            <ul className="m-0 list-none p-0">
              {group.entries.map((i) => {
                const entry = entries[i]!;
                const record = recordOf(answers, entry);
                return (
                  <li key={`${entry.dir}-${entry.number}`}>
                    <Row
                      entry={entry}
                      index={i}
                      clue={shownClue(record)}
                      was={offeredClue(answers, entry)?.letters ?? null}
                      state={states[i]!}
                      numbers={numbers}
                      current={i === current}
                      tabbable={i === (current ?? groups[0]?.entries[0])}
                      onSelect={select}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {foot}
    </section>
  );
}

const Row = memo(function Row({
  entry,
  index,
  clue,
  was,
  state,
  numbers,
  current,
  tabbable,
  onSelect,
}: {
  entry: EntryView;
  index: number;
  clue: Clue | null;
  was: Letters | null;
  state: ClueState;
  numbers: NumberLookup;
  current: boolean;
  tabbable: boolean;
  onSelect: (index: number) => void;
}) {
  return (
    <ListRow
      aria-current={current || undefined}
      tabIndex={tabbable ? 0 : -1}
      onClick={() => onSelect(index)}
    >
      <StateMark state={state} />
      <ListRowTag>{entryTag(entry)}</ListRowTag>
      <span
        className={cx(
          "min-w-0 flex-1 truncate font-mono text-caption",
          entry.themeEntry || entry.revealer
            ? "text-text-accent"
            : "text-text-muted",
        )}
      >
        {entry.pattern}
      </span>
      <Difficulty value={clue?.difficulty} />
      <span
        className={cx(
          "ml-4.5 basis-full truncate",
          clue === null && "text-text-muted",
        )}
      >
        {clue !== null ? (
          <ClueLine clue={clue} numbers={numbers} />
        ) : was !== null ? (
          text.wasAnswer({ answer: was })
        ) : entry.letters === null ? (
          text.state.notFilled
        ) : (
          text.noClueYet
        )}
      </span>
    </ListRow>
  );
});
