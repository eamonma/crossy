// Review: every clue read through in print order, two columns, with its warnings. The answers and
// notes stay out of sight until asked for, so the clues read the way a solver meets them.
import { useId, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Copy as Shared } from "@crossy/copy/web";
import { Label } from "@/components/ui/label";
import { ListRow, ListRowTag, ListRowText } from "@/components/ui/list-row";
import { Switch } from "@/components/ui/switch";
import { Segmented } from "@/components/ui/segmented";
import { plainText, recordOf, shownClue } from "@crossy/clues";
import type { Dir } from "@crossy/clues";
import { ClueLine, Difficulty, StateMark } from "./marks";
import { useSource } from "../../grid/source";
import type { MutableSource } from "../../grid/source";
import { useClueDesk } from "./useClueDesk";
import { nameOf as entryName, warningText } from "@crossy/studio-desk";
import type { ClueFilter } from "@crossy/studio-desk";
import { PanelHead, SectionHead } from "../parts/Head";
import "./clues.css";

const text = Copy.studioClues;

export function ClueReview({
  filters,
  onEdit,
}: {
  /** Which clues are listed. */
  filters: MutableSource<ClueFilter>;
  /** Open an entry's page, which is now the one in hand. */
  onEdit: () => void;
}) {
  const { entries, warnings, states, counts, act } = useClueDesk();
  const filter = useSource(filters);
  const [answersShown, setAnswersShown] = useState(false);
  const switchId = useId();
  const withWarnings = warnings.filter((list) => list.length > 0).length;
  const noClue = counts.noClue + counts.suggested;
  const keep = (i: number): boolean =>
    filter === "all" ||
    (filter === "warnings"
      ? (warnings[i]?.length ?? 0) > 0
      : states[i] === "noClue" || states[i] === "suggested");

  const column = (dir: Dir) => {
    const list = entries.flatMap((entry, i) =>
      entry.dir === dir && keep(i) ? [i] : [],
    );
    return (
      <section key={dir} className="min-w-0">
        <SectionHead>
          {Shared.solve.direction.name({ direction: dir })}
        </SectionHead>
        {list.length === 0 ? (
          <p className="m-0 mt-3 text-ui text-text-muted">
            {filter === "warnings"
              ? text.review.noWarnings
              : text.review.allClued}
          </p>
        ) : (
          <ol className="m-0 list-none p-0">
            {list.map((i) => (
              <Line
                key={i}
                index={i}
                answersShown={answersShown}
                onEdit={() => {
                  act.select(i);
                  onEdit();
                }}
              />
            ))}
          </ol>
        )}
      </section>
    );
  };

  return (
    <section aria-label={text.review.title} className="sc-review">
      <header className="flex flex-col gap-3">
        <PanelHead>
          {text.list.final({ final: counts.final, total: counts.total })}
        </PanelHead>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Segmented<ClueFilter>
            ariaLabel={text.review.show}
            value={filter}
            options={[
              { value: "all", label: text.review.all({ count: counts.total }) },
              {
                value: "warnings",
                label: text.review.warnings({ count: withWarnings }),
              },
              { value: "noClue", label: text.review.noClue({ count: noClue }) },
            ]}
            onChange={filters.set}
            wrap
          />
          <Label htmlFor={switchId}>
            <Switch
              id={switchId}
              checked={answersShown}
              onCheckedChange={setAnswersShown}
            />
            {text.review.answers}
          </Label>
        </div>
      </header>
      <div className="sc-columns">
        {column("across")}
        {column("down")}
      </div>
    </section>
  );
}

function Line({
  index,
  answersShown,
  onEdit,
}: {
  index: number;
  answersShown: boolean;
  onEdit: () => void;
}) {
  const { entries, answers, warnings, states, numbers } = useClueDesk();
  const entry = entries[index]!;
  const record = recordOf(answers, entry);
  const clue = shownClue(record);
  const words =
    clue === null
      ? entry.letters === null
        ? text.state.notFilled
        : text.noClueYet
      : plainText(clue.parts, numbers);
  return (
    <li>
      <ListRow
        aria-label={text.review.edit({ entry: entryName(entry), clue: words })}
        onClick={onEdit}
      >
        <ListRowTag>{entry.number}</ListRowTag>
        <ListRowText>
          {clue === null ? (
            <span className="text-text-muted">{words}</span>
          ) : (
            <ClueLine clue={clue} numbers={numbers} />
          )}
        </ListRowText>
        <StateMark state={states[index]!} />
      </ListRow>
      {answersShown && (
        <p className="m-0 pl-7 flex flex-wrap items-center gap-x-3 pb-1 text-caption text-text-muted">
          <span className="font-mono">{entry.pattern}</span>
          <Difficulty value={clue?.difficulty} />
          {record?.note !== undefined && <span>{record.note}</span>}
        </p>
      )}
      {(warnings[index] ?? []).map((warning, i) => (
        <p key={i} className="m-0 pl-7 pb-1 text-caption text-text-muted">
          {warningText(warning, entries)}
        </p>
      ))}
    </li>
  );
}
