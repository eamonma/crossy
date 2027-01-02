// To do: every entry with something left to do, the ones that need you first.
import { useMemo } from "react";
import { Copy } from "@crossy/copy/studio";
import {
  ListRow,
  ListRowEnd,
  ListRowTag,
  ListRowText,
} from "@/components/ui/list-row";
import {
  goToEntry,
  nameOf,
  samePlace,
  tagOf,
  todoOf,
  writeClue,
} from "@crossy/studio-desk";
import type { TodoGroup, TodoRow } from "@crossy/studio-desk";
import { useStudio } from "../contracts";
import type { EntryView, PanelProps } from "../contracts";
import { PanelHead, SectionHead } from "../parts/Head";
import { useFindings } from "./useFindings";
import { useSelected, useSurvey } from "./useSelected";
import { goToPanel } from "./goToPanel";
import "./panels.css";

const text = Copy.studioWords.todo;

export function Todo({ studio, services, layout, form }: PanelProps) {
  const view = useStudio(studio, (s) => s.view);
  const survey = useSurvey(services.autofill);
  const selected = useSelected(studio);
  const { groups, left, notStarted } = useMemo(
    () => todoOf(view, survey),
    [view, survey],
  );
  const { errors, warnings, clues } = useFindings(studio, services);
  const others = errors.length + warnings.length + (clues > 0 ? 1 : 0);
  const go = (entry: EntryView, group: TodoGroup): void => {
    goToEntry(studio, entry);
    if (group === "noClue") {
      goToPanel({ layout, form }, "clues");
      writeClue(studio);
    } else if (form === "desktop")
      // Its words, beside the list. The list keeps the keyboard, to go on down it.
      layout.front("fill");
  };
  return (
    <div className="sw-panel" data-form={form}>
      <div className="sw-top">
        <PanelHead
          fact={
            notStarted || left === 0 ? undefined : text.left({ count: left })
          }
        >
          {Copy.studio.panels.todo.title}
        </PanelHead>
        {(notStarted || left === 0) && (
          <p className="m-0 text-ui text-text-muted">
            {notStarted ? text.notStarted : text.done}
          </p>
        )}
      </div>
      <div className="sw-scroll">
        {!notStarted &&
          groups.map(({ id, rows }) => (
            <section
              key={id}
              aria-label={text.group[id]}
              className="not-first:mt-4"
            >
              <div className="sticky top-0 z-10 bg-panel py-1">
                <SectionHead count={rows.length}>{text.group[id]}</SectionHead>
              </div>
              <ul>
                {rows.map((row) => (
                  <li key={`${row.entry.dir}-${row.entry.number}`}>
                    <Row
                      row={row}
                      current={
                        selected !== undefined && samePlace(selected, row.entry)
                      }
                      onGo={() => go(row.entry, id)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        {others > 0 && (
          <ListRow onClick={() => goToPanel({ layout, form }, "problems")}>
            <ListRowText>{text.problems({ count: others })}</ListRowText>
          </ListRow>
        )}
      </div>
    </div>
  );
}

function Row({
  row: { entry, words },
  current,
  onGo,
}: {
  row: TodoRow;
  current: boolean;
  onGo: () => void;
}) {
  return (
    <ListRow aria-current={current || undefined} onClick={onGo}>
      <ListRowTag aria-hidden>{tagOf(entry)}</ListRowTag>
      <span className="sr-only">{nameOf(entry)}</span>
      <span className="min-w-0 truncate font-mono text-caption text-text-muted">
        {entry.pattern}
      </span>
      {words !== null && (
        <ListRowEnd>
          {words === 0 ? (
            text.noWords
          ) : (
            <>
              <span aria-hidden>{words.toLocaleString("en-US")}</span>
              <span className="sr-only">{text.wordsFit({ count: words })}</span>
            </>
          )}
        </ListRowEnd>
      )}
    </ListRow>
  );
}
