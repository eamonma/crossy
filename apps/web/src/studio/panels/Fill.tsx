// The Fill panel: the selected entry, the words that fit it, and autofill for the rest.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Copy } from "@crossy/copy/studio";
import { DotsHorizontalIcon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useSource } from "../../grid/source";
import { hardestEntry, squaresAround, squaresToClear } from "../autofill";
import { usePreferences, useSession, useStudio } from "../contracts";
import type { EntryView, PanelProps, PuzzleView } from "../contracts";
import { DefinitionLine, useDefinitions } from "../definitions";
import { AutofillOptions, AutofillOptionsButton } from "./AutofillOptions";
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
import { Figures } from "../Figures";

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
  // A new puzzle with theme entries has no grid to fill yet, and every word fits an empty row.
  const waiting = useStudio(
    studio,
    ({ document, view: { notInGrid, numbers } }) =>
      numbers.blackSquares === 0 &&
      numbers.filledSquares === 0 &&
      notInGrid.some((letters) => {
        const answer = document.answers[letters];
        return answer?.themeEntry === true || answer?.revealer === true;
      }),
  );
  const listed = !waiting && (filled === null || others === filled);
  const place =
    entry === undefined ? "" : `${entry.dir} ${entry.row} ${entry.col}`;
  return (
    <div ref={ref} className="sw-panel" data-form={props.form}>
      <div className="sw-top">
        {entry === undefined || waiting ? (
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
            {/* On a phone the grid is right above, and the words need the room. */}
            {props.form === "desktop" && (
              <EntrySquares {...{ studio, entry, view }} />
            )}
          </>
        )}
        <FillRun {...{ studio, autofill }} />
        {waiting ? (
          <p className="m-0 text-ui text-text-muted">{text.fill.notYet}</p>
        ) : (
          entry === undefined && (
            <p className="m-0 text-ui text-text-muted">{text.entry.none}</p>
          )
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
        <span tabIndex={0}>
          <Figures>{text.fill.score({ score })}</Figures>
        </span>
      </TooltipTrigger>
      <TooltipContent>{text.fill.scoreTip}</TooltipContent>
    </Tooltip>
  );
}

/** What fills the rest: the whole grid, the part round this entry, and the hardest place to go. */
function Foot({
  studio,
  services,
  layout,
  form,
  entry,
  busy,
}: PanelProps & { entry: EntryView | undefined; busy: boolean }) {
  const { autofill } = services;
  const step = useSyncExternalStore(
    layout.subscribe,
    () => layout.read().current,
  );
  const [options, setOptions] = useState(false);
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
  const full = openSquares > 0 && filledSquares === openSquares && !busy;
  // One filled button on screen: the step's own. Where clues are written it is theirs, and on a new
  // puzzle with theme entries it is Build a grid.
  const { blackSquares } = view.numbers;
  const fresh =
    blackSquares * 20 < openSquares + blackSquares && filledSquares === 0;
  const leads =
    form === "phone" ||
    (step === "theme"
      ? !fresh
      : step !== "clues" && step !== "review" && step !== "allClueTools");
  const lead = leads ? "default" : "secondary";
  const act = {
    fill: {
      name: full ? text.fill.autofillAgain : text.fill.autofill,
      can: ready,
      run: () => autofill.start(),
    },
    around: entry !== undefined &&
      around.length > 0 && {
        name: text.fill.autofillEntry({ entry: nameOf(entry) }),
        can: ready,
        run: () => autofill.start({ squares: around }),
      },
    hardest: !full && {
      name: text.fill.goHardest,
      can: hardest !== null,
      run: () => hardest !== null && goToEntry(studio, hardest),
    },
    accept: suggestedSquares > 0 && {
      name: text.fill.acceptAll,
      can: editable,
      run: () =>
        studio.run({ type: "accept", squares: [...view.slices.suggested] }),
    },
  };
  const again = suggestedSquares > 0;
  if (form === "phone") {
    // One row, so the words have the room. What does not fit in it is a tap further.
    const first = full ? act.accept : act.fill;
    const rest = [
      full && again && act.fill,
      act.around,
      !full && act.accept,
    ].filter((action) => action !== false);
    return (
      <div className="sw-foot">
        {first === false ? (
          <p className="m-0 text-ui text-text-muted">{text.fill.gridFilled}</p>
        ) : (
          <Act {...first} variant="default" />
        )}
        {act.hardest !== false && <Act {...act.hardest} variant="quietLink" />}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto"
              aria-label={text.fill.moreActions}
            >
              <DotsHorizontalIcon aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {rest.map(({ name, can, run }) => (
              <DropdownMenuItem key={name} disabled={!can} onSelect={run}>
                {name}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem onSelect={() => setOptions(true)}>
              {text.fill.options.title}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <AutofillOptions
          {...{ studio, services }}
          open={options}
          onOpenChange={setOptions}
        />
      </div>
    );
  }
  return (
    <div className="sw-foot">
      {full ? (
        <>
          <p className="m-0 mr-auto text-ui text-text-muted">
            {text.fill.gridFilled}
          </p>
          {act.accept !== false && <Act {...act.accept} variant="default" />}
          {again && <Act {...act.fill} variant="secondary" />}
        </>
      ) : (
        <>
          <Act {...act.fill} variant={lead} />
          {act.around !== false && <Act {...act.around} variant="secondary" />}
          {act.hardest !== false && (
            <span className="ml-auto">
              <Act {...act.hardest} variant="quietLink" />
            </span>
          )}
        </>
      )}
      <AutofillOptionsButton {...{ studio, services }} short />
    </div>
  );
}

function Act({
  name,
  can,
  run,
  variant,
}: {
  name: string;
  can: boolean;
  run: () => void;
  variant: "default" | "secondary" | "quietLink";
}) {
  return (
    <Button variant={variant} size="lg" disabled={!can} onClick={run}>
      {name}
    </Button>
  );
}

/** A list of one word that stays the same list while the word does. */
function useStable(word: string | null): readonly string[] {
  const [list, setList] = useState<readonly string[]>([]);
  useEffect(() => setList(word === null ? [] : [word]), [word]);
  return list;
}
