// The Fill panel: the selected entry, the words that fit it, and autofill for the rest.
import { useEffect, useId, useRef, useState } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useSource } from "../../grid/source";
import { Segmented } from "../../ui/settings/layout";
import { hardestEntry, squaresAround, squaresToClear } from "../autofill";
import { usePreferences, useSession, useStudio } from "../contracts";
import type { EntryView, PanelProps, PuzzleView } from "../contracts";
import { DefinitionLine, useDefinitions } from "../definitions";
import { FillRun } from "./FillRun";
import { FillWords } from "./FillWords";
import {
  goToEntry,
  nameOf,
  useSelected,
  useShown,
  useSurvey,
} from "./useSelected";
import "./panels.css";

const text = Copy.studioWords;

export function Fill(props: PanelProps) {
  const { studio, services } = props;
  const { autofill } = services;
  const ref = useRef<HTMLDivElement>(null);
  const shown = useShown(ref);
  const view = useStudio(studio, (s) => s.view);
  const entry = useSelected(studio);
  // Other words for a filled entry, asked for by its letters: a new answer starts closed.
  const [others, setOthers] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useSource(
    autofill.run,
    (run) =>
      run.status === "working" || (run.status === "ended" && !run.placed),
  );
  const filled = entry?.letters ?? null;
  const listed = filled === null || others === filled;
  const place =
    entry === undefined ? "" : `${entry.dir} ${entry.row} ${entry.col}`;
  return (
    <div ref={ref} className="sw-panel" data-form={props.form}>
      <div className="sw-top">
        {entry === undefined ? (
          <h2 className="m-0 text-body font-semibold">
            {Copy.studio.panels.fill.title}
          </h2>
        ) : (
          <>
            <h2
              ref={heading}
              tabIndex={-1}
              className="m-0 flex items-baseline gap-2 text-body font-semibold outline-none"
            >
              {nameOf(entry)}
              <span className="text-caption font-normal text-text-muted">
                {text.entry.length({ count: entry.squares.length })}
              </span>
            </h2>
            <EntrySquares {...{ studio, entry, view }} />
          </>
        )}
        <FillRun {...{ studio, autofill }} />
        {entry === undefined && (
          <p className="m-0 text-ui text-text-muted">{text.entry.none}</p>
        )}
        {entry !== undefined && filled !== null && (
          <FilledEntry
            {...props}
            entry={entry}
            letters={filled}
            others={listed}
            onOthers={() => setOthers(filled)}
          />
        )}
      </div>
      <div className="sw-scroll">
        {entry !== undefined && listed && (
          <FillWords
            key={place}
            {...props}
            entry={entry}
            asking={shown && !busy}
            onUsed={() => heading.current?.focus()}
          />
        )}
      </div>
      <Foot {...props} entry={entry} busy={busy} />
    </div>
  );
}

function EntrySquares({
  studio,
  entry,
  view,
}: Pick<PanelProps, "studio"> & { entry: EntryView; view: PuzzleView }) {
  const cursor = useSession(studio.session, (s) => s.cursor);
  const { letters, suggested } = view.slices;
  return (
    // The grid says all of this to a screen reader. This is for the eye and the mouse.
    <div className="sw-squares" aria-hidden>
      {entry.squares.map((square) => (
        <button
          key={square}
          type="button"
          tabIndex={-1}
          aria-current={square === cursor || undefined}
          data-suggested={suggested.has(square) || undefined}
          onClick={() =>
            studio.session.set({ cursor: square, direction: entry.dir })
          }
        >
          {letters.get(square)}
        </button>
      ))}
    </div>
  );
}

/** An entry with a word in it: what it means, what it scores, and what can be done with it. */
function FilledEntry({
  studio,
  services,
  entry,
  letters,
  others,
  onOthers,
}: PanelProps & {
  entry: EntryView;
  letters: string;
  others: boolean;
  onOthers: () => void;
}) {
  const view = useStudio(studio, (s) => s.view);
  const editable = useStudio(studio, (s) => s.editable);
  const score = useSource(services.autofill.scores, (scores) =>
    scores.get(letters),
  );
  const { showDefinitions } = usePreferences(services.preferences);
  const wanted = useStable(showDefinitions ? letters : null);
  const { known } = useDefinitions(services.definitions, wanted);
  const suggested = entry.squares.filter((square) =>
    view.slices.suggested.has(square),
  );
  const clearable = squaresToClear(view, entry);
  return (
    <div className="flex flex-col gap-2 text-ui">
      {showDefinitions && (
        <DefinitionLine letters={letters} state={known.get(letters)} card />
      )}
      <p className="m-0 flex flex-wrap gap-x-3 text-text-muted">
        {typeof score === "number" && <Score score={score} />}
        {score === null && (
          <span>{text.fill.word.notListed({ word: letters })}</span>
        )}
        {suggested.length > 0 && <span>{text.fill.word.suggested}</span>}
        {entry.locked && <span>{text.fill.word.locked}</span>}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {suggested.length > 0 && (
          <Button
            variant="secondary"
            size="lg"
            disabled={!editable}
            onClick={() => studio.run({ type: "accept", squares: suggested })}
          >
            {text.fill.word.accept}
          </Button>
        )}
        {!others && !entry.locked && (
          <Button variant="secondary" size="lg" onClick={onOthers}>
            {text.fill.word.others}
          </Button>
        )}
        {clearable.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="quietLink"

                disabled={!editable}
                onClick={() =>
                  studio.run({ type: "clear", squares: clearable })
                }
              >
                {text.fill.word.clear}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{text.fill.word.clearHint}</TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
  );
}

function Score({ score }: { score: number }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="tabular-nums">
          {text.fill.score({ score })}
        </span>
      </TooltipTrigger>
      <TooltipContent>{text.fill.scoreTip}</TooltipContent>
    </Tooltip>
  );
}

const SCORES = ["50", "60", "70", "80"] as const;

/** What fills the rest: the whole grid, the part round this entry, and the hardest place to go. */
function Foot({
  studio,
  services,
  form,
  entry,
  busy,
}: PanelProps & { entry: EntryView | undefined; busy: boolean }) {
  const { autofill } = services;
  const view = useStudio(studio, (s) => s.view);
  const editable = useStudio(studio, (s) => s.editable);
  const survey = useSurvey(autofill);
  const { openSquares, filledSquares, suggestedSquares } = view.numbers;
  const ready = editable && survey !== null && !busy;
  const hardest = survey === null ? null : hardestEntry(survey, view);
  const around =
    entry === undefined
      ? []
      : squaresAround(view, entry).filter(
          (square) => !view.slices.letters.has(square),
        );
  return (
    <div className="sw-foot">
      {openSquares > 0 && filledSquares === openSquares && !busy ? (
        <p className="m-0 mr-auto text-ui text-text-muted">
          {text.fill.gridFilled}
        </p>
      ) : (
        <>
          <Button size="lg" disabled={!ready} onClick={() => autofill.start()}>
            {text.fill.autofill}
          </Button>
          {entry !== undefined && around.length > 0 && (
            <Button
              variant="secondary"
              size="lg"
              disabled={!ready}
              onClick={() => autofill.start({ squares: around })}
            >
              {text.fill.autofillEntry({ entry: nameOf(entry) })}
            </Button>
          )}
          <Button
            variant="quietLink"
            className="ml-auto"
            disabled={hardest === null}
            onClick={() => hardest !== null && goToEntry(studio, hardest)}
          >
            {text.fill.goHardest}
          </Button>
        </>
      )}
      {suggestedSquares > 0 && filledSquares === openSquares && !busy && (
        <>
          <Button
            size="lg"
            disabled={!editable}
            onClick={() =>
              studio.run({
                type: "accept",
                squares: [...view.slices.suggested],
              })
            }
          >
            {text.fill.acceptAll}
          </Button>
          <Button
            variant="secondary"
            size="lg"
            disabled={!ready}
            onClick={() => autofill.start()}
          >
            {text.fill.autofillAgain}
          </Button>
        </>
      )}
      {form === "desktop" && <MinScore studio={studio} />}
    </div>
  );
}

/** The lowest score autofill may use. On a phone it is in the Word list alone, where there is room. */
export function MinScore({ studio }: Pick<PanelProps, "studio">) {
  const minScore = useStudio(studio, (s) => s.document.autofill.minScore);
  const label = useId();
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-2 text-ui">
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} id={label} className="text-text-muted">
            {text.fill.minScore}
          </span>
        </TooltipTrigger>
        <TooltipContent>{text.fill.minScoreHint}</TooltipContent>
      </Tooltip>
      <Segmented
        ariaLabelledBy={label}
        value={String(minScore)}
        options={[
          ...SCORES,
          ...(SCORES.some((s) => s === String(minScore))
            ? []
            : [String(minScore)]),
        ].map((value) => ({ value, label: value }))}
        onChange={(value) =>
          studio.run({
            type: "setAutofill",
            settings: { minScore: Number(value) },
          })
        }
      />
    </div>
  );
}

/** A list of one word that stays the same list while the word does. */
function useStable(word: string | null): readonly string[] {
  const [list, setList] = useState<readonly string[]>([]);
  useEffect(() => setList(word === null ? [] : [word]), [word]);
  return list;
}
