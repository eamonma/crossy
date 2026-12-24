// Theme entries: what the puzzle is about. Write them down, find each a place, or have a whole grid
// built around them.
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import { Copy } from "@crossy/copy/studio";
import { lettersOf } from "@crossy/studio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useSource } from "../../grid/source";
import { InlineError } from "../../ui/settings/layout";
import { otherWords } from "../autofill";
import { readWrittenForm } from "../clues";
import { starsIn } from "@crossy/clues";
import { setStars } from "../clues/stars";
import { useStudio } from "../contracts";
import type { EntryView, PanelProps, PuzzleView } from "../contracts";
import { plain } from "../written";
import { AutofillOptionsButton } from "./AutofillOptions";
import { FillRun } from "./FillRun";
import { noGridYet, themeEntriesOf } from "./theme";
import { placesFor } from "./themePlaces";
import type { ThemePlace } from "./themePlaces";
import { goToEntry, nameOf } from "./useSelected";
import "./panels.css";

const text = Copy.studioWords.theme;

export function ThemeEntries(props: PanelProps) {
  const { studio, services, form, layout } = props;
  // What autofill says is said once: in the Fill panel when the layout has it, or under the grid.
  const fillBeside = useSyncExternalStore(layout.subscribe, () =>
    layout.read().panels.includes("fill"),
  );
  const document = useStudio(studio, (s) => s.document);
  const editable = useStudio(studio, (s) => s.editable);
  const view = useStudio(studio, (s) => s.view);
  const theme = themeEntriesOf(document);
  return (
    <div className="sw-panel" data-form={form}>
      <div className="sw-top">
        <h2 className="m-0 text-body font-semibold">
          {Copy.studio.panels.themeEntries.title}
        </h2>
        {theme.length === 0 && (
          <p className="m-0 text-ui text-text-muted">{text.intro}</p>
        )}
        <AddEntry {...props} known={theme} />
        {!(form === "desktop" && fillBeside) && (
          <FillRun studio={studio} autofill={services.autofill} only="build" />
        )}
      </div>
      <div className="sw-scroll">
        <ul className="flex flex-col gap-3" aria-label={text.list}>
          {theme.map((letters) => (
            <ThemeEntry
              key={letters}
              {...props}
              letters={letters}
              view={view}
              editable={editable}
            />
          ))}
        </ul>
        <Stars studio={studio} view={view} editable={editable} />
      </div>
      <Build {...props} />
    </div>
  );
}

/** Stars on the theme clues, once there is one to put a star on. */
function Stars({
  studio,
  view,
  editable,
}: Pick<PanelProps, "studio"> & { view: PuzzleView; editable: boolean }) {
  const answers = useStudio(studio, (s) => s.document.answers);
  const { without, starred } = starsIn(view.entries, answers);
  if (without.length + starred.length === 0) return null;
  const on = without.length > 0;
  return (
    <Button
      variant="secondary"
      className="mt-4"
      disabled={!editable}
      onClick={() => setStars(studio, on)}
    >
      {on ? Copy.studioClues.stars.add : Copy.studioClues.stars.remove}
    </Button>
  );
}

function AddEntry({
  studio,
  known,
}: PanelProps & { known: readonly string[] }) {
  const editable = useStudio(studio, (s) => s.editable);
  const [written, setWritten] = useState("");
  const [error, setError] = useState<string | null>(null);
  const label = useId();
  const add = (e: FormEvent): void => {
    e.preventDefault();
    const answer = plain(written).trim();
    const letters = lettersOf(answer);
    if (letters.length < 3) return setError(text.tooShort);
    if (known.includes(letters))
      return setError(text.already({ answer: letters }));
    studio.run({ type: "addThemeEntry", answer });
    setWritten("");
    setError(null);
  };
  return (
    <form onSubmit={add} className="flex flex-col gap-1">
      <Label htmlFor={label} className="sr-only">
        {text.field}
      </Label>
      <div className="flex gap-2">
        <Input
          id={label}
          value={written}
          placeholder={text.placeholder}
          autoComplete="off"
          disabled={!editable}
          aria-invalid={error !== null || undefined}
          maxLength={50}
          onChange={(e) => {
            setWritten(e.target.value);
            setError(null);
          }}
        />
        <Button
          type="submit"
          variant="secondary"
          size="lg"
          disabled={!editable}
        >
          {text.add}
        </Button>
      </div>
      <InlineError message={error} />
    </form>
  );
}

function ThemeEntry({
  studio,
  services,
  letters,
  view,
  editable,
}: PanelProps & { letters: string; view: PuzzleView; editable: boolean }) {
  const record = useStudio(studio, (s) => s.document.answers[letters]);
  const at = view.entries.find((entry) => entry.letters === letters);
  const [finding, setFinding] = useState(false);
  if (record === undefined) return null;
  const { cols, rows } = view.slices.shape;
  const tooLong = letters.length > Math.max(cols, rows);
  const set = (fields: { required?: boolean; revealer?: true | null }): void =>
    studio.run({ type: "setAnswer", letters, fields });
  return (
    <li className="sw-theme">
      <Written
        {...{ studio, letters, editable }}
        written={record.answer ?? letters}
      />
      <p className="m-0 flex flex-wrap items-baseline gap-x-3 text-caption text-text-muted">
        <span>{Copy.studioWords.entry.length({ count: letters.length })}</span>
        {at !== undefined ? (
          <Button variant="quietLink" onClick={() => goToEntry(studio, at)}>
            {text.inGrid({ entry: nameOf(at) })}
          </Button>
        ) : (
          <>
            <span>{tooLong ? text.tooLong : text.notInGrid}</span>
            {!tooLong && (
              <Button
                variant="quietLink"
                aria-expanded={finding}
                onClick={() => setFinding(!finding)}
              >
                {text.find}
              </Button>
            )}
          </>
        )}
        <span className="ml-auto">
          <Button
            variant="quietLink"
            disabled={!editable}
            aria-label={text.remove({ answer: letters })}
            onClick={() => studio.run({ type: "removeThemeEntry", letters })}
          >
            {text.removeShort}
          </Button>
        </span>
      </p>
      {finding && at === undefined && (
        <Places
          {...{ studio, letters, view, editable }}
          autofill={services.autofill}
          onPlaced={() => setFinding(false)}
        />
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Label>
          <Switch
            checked={record.required !== false}
            disabled={!editable}
            onCheckedChange={(required) => set({ required })}
          />
          {text.required}
        </Label>
        <Label>
          <Switch
            checked={record.revealer === true}
            disabled={!editable}
            onCheckedChange={(on) => set({ revealer: on ? true : null })}
          />
          {text.revealer}
        </Label>
      </div>
    </li>
  );
}

/** The answer with its spaces and accents, corrected in place. It must spell the same letters. */
function Written({
  studio,
  letters,
  written,
  editable,
}: Pick<PanelProps, "studio"> & {
  letters: string;
  written: string;
  editable: boolean;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const form = typed === null ? null : readWrittenForm(letters, typed);
  const wrong = form !== null && !form.ok;
  const save = (): void => {
    if (form?.ok === true)
      studio.run({
        type: "setAnswer",
        letters,
        fields: { answer: form.answer },
      });
    if (!wrong) setTyped(null);
  };
  return (
    <div>
      <Input
        value={typed ?? written}
        aria-label={text.written({ answer: letters })}
        aria-invalid={wrong || undefined}
        autoComplete="off"
        disabled={!editable}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          else if (e.key === "Escape") setTyped(null);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
      <InlineError
        message={
          wrong
            ? text.writtenWrong({
                typed: lettersOf(plain(typed!)),
                answer: letters,
              })
            : null
        }
      />
    </div>
  );
}

/** Tried at most, best first: each takes a moment. */
const TRIED = 8;
type Verdict = "works" | "fails";

function Places({
  studio,
  autofill,
  letters,
  view,
  editable,
  onPlaced,
}: Pick<PanelProps, "studio"> & {
  autofill: PanelProps["services"]["autofill"];
  letters: string;
  view: PuzzleView;
  editable: boolean;
  onPlaced: () => void;
}) {
  const [verdicts, setVerdicts] = useState<ReadonlyMap<EntryView, Verdict>>(
    new Map(),
  );
  const survey = useSource(autofill.survey, (s) => s.status);
  const places = placesFor(letters, view).slice(0, TRIED);
  useEffect(() => {
    let left = false;
    const known = new Map<EntryView, Verdict>();
    void (async () => {
      for (const { entry } of placesFor(letters, view).slice(0, TRIED)) {
        const { fillable } = await autofill.surveyWith({
          letters: new Map(entry.squares.map((s, i) => [s, letters[i]!])),
          without: otherWords(view, entry).without,
        });
        if (left) return;
        known.set(entry, fillable === "no" ? "fails" : "works");
        setVerdicts(new Map(known));
      }
    })().catch(() => {}); // places stay unjudged, and can still be used
    return () => {
      left = true;
    };
  }, [autofill, letters, view, survey]);
  const put = ({ entry }: ThemePlace): void => {
    for (const command of otherWords(view, entry).put(letters))
      studio.run(command, { join: `theme/${letters}` });
    goToEntry(studio, entry);
    onPlaced();
  };
  if (places.length === 0)
    return (
      <p className="m-0 text-ui" role="status">
        {text.noPlace({ count: letters.length })}
      </p>
    );
  const judged = [...places].sort(
    (a, b) =>
      Number(verdicts.get(a.entry) === "fails") -
      Number(verdicts.get(b.entry) === "fails"),
  );
  return (
    <ul className="sw-fixes" aria-busy={verdicts.size < places.length}>
      {judged.map((place) => {
        const verdict = verdicts.get(place.entry);
        const says = [
          verdict === "works" && text.placeWorks,
          verdict === "fails" && text.placeFails,
          place.replaces > 0 && text.placeClears({ count: place.replaces }),
        ].filter(Boolean);
        return (
          <li key={`${place.entry.dir}-${place.entry.number}`}>
            <button
              type="button"
              className="sw-fix"
              disabled={!editable}
              onClick={() => put(place)}
            >
              <span className="font-medium">
                {text.place({ entry: nameOf(place.entry) })}
              </span>
              <span className="text-text-muted">
                {verdict === undefined ? text.finding : says.join(" ")}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A whole grid: the offer while there is none, a choice once there is one. */
function Build({ studio, services }: PanelProps) {
  const { autofill } = services;
  const document = useStudio(studio, (s) => s.document);
  const editable = useStudio(studio, (s) => s.editable);
  const fresh = noGridYet(useStudio(studio, (s) => s.view.numbers));
  const run = useSource(autofill.run);
  const ready = useSource(autofill.survey, (s) => s.status === "ready");
  const busy =
    run.status === "working" || (run.status === "ended" && !run.placed);
  // Asked again for each version of the document, which is what the answer depends on.
  void document;
  const why = autofill.cannotBuild();
  return (
    <div className="sw-foot">
      <Button
        variant={fresh ? "default" : "secondary"}
        size="lg"
        disabled={!editable || !ready || busy || why !== null}
        onClick={autofill.build}
      >
        {fresh ? text.build : text.buildAgain}
      </Button>
      {(why !== null || !fresh) && (
        <p className="m-0 min-w-0 flex-1 basis-40 text-caption text-text-muted">
          {why !== null ? text.cannot[why] : text.buildReplaces}
        </p>
      )}
      <span className="ml-auto">
        <AutofillOptionsButton {...{ studio, services }} short />
      </span>
    </div>
  );
}
