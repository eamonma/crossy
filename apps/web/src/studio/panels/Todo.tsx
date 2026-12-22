// To do: every entry with something left to do, the ones that need you first.
import { useMemo } from "react";
import { Copy } from "@crossy/copy/studio";
import { CapsLabel } from "../../ui/primitives";
import { samePlace } from "../autofill";
import { useStudio } from "../contracts";
import type { EntryView, PanelProps } from "../contracts";
import { useFindings } from "./findings";
import { todoOf } from "./todoOf";
import type { TodoGroup, TodoRow } from "./todoOf";
import {
  goToEntry,
  nameOf,
  tagOf,
  useSelected,
  useSurvey,
} from "./useSelected";
import { writeClue } from "../clues/view";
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
        <h2 className="m-0 text-body font-semibold">
          {Copy.studio.panels.todo.title}
        </h2>
        <p className="m-0 text-ui text-text-muted">
          {notStarted
            ? text.notStarted
            : left === 0
              ? text.done
              : text.left({ count: left })}
        </p>
      </div>
      <div className="sw-scroll">
        {!notStarted &&
          groups.map(({ id, rows }) => (
            <section key={id} aria-label={text.group[id]}>
              <h3 className="sticky top-0 z-10 m-0 bg-panel px-2 py-1 whitespace-nowrap">
                <CapsLabel>
                  {text.group[id]} {rows.length}
                </CapsLabel>
              </h3>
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
          <button
            type="button"
            className="sw-row"
            onClick={() => goToPanel({ layout, form }, "problems")}
          >
            {text.problems({ count: others })}
          </button>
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
    <button
      type="button"
      className="sw-row"
      aria-current={current || undefined}
      onClick={onGo}
    >
      <span className="font-medium tabular-nums" aria-hidden>
        {tagOf(entry)}
      </span>
      <span className="sr-only">{nameOf(entry)}</span>
      <span className="min-w-0 truncate font-mono text-caption text-text-muted">
        {entry.pattern}
      </span>
      {words !== null && (
        <span className="ml-auto text-caption text-text-muted">
          {words === 0 ? (
            text.noWords
          ) : (
            <>
              <span className="tabular-nums" aria-hidden>
                {words.toLocaleString("en-US")}
              </span>
              <span className="sr-only">{text.wordsFit({ count: words })}</span>
            </>
          )}
        </span>
      )}
    </button>
  );
}
