// Errors and warnings: what stops the puzzle being published, and what the maker may want to look at.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { useSource } from "../../grid/source";
import { troubleText } from "../fill/wording";
import { useStudio } from "../contracts";
import type {
  PanelProps,
  Problem,
  StudioServices,
  StudioStore,
  Warning,
} from "../contracts";
import {
  errorLine,
  nameOfWarning,
  placesOf,
  useFindings,
  warningLine,
} from "./findings";
import { namer } from "./useSelected";
import { readClues, writeClue } from "../clues/view";
import { goToPanel } from "./goToPanel";
import "./panels.css";
import { Figures } from "../Figures";

const text = Copy.studioWords.problems;

const ABOUT_CLUES: ReadonlySet<string> = new Set([
  "CLUE_MISSING",
  "CLUE_NOT_ACCEPTED",
  "CLUE_REFERENCE_MISSING",
  "ANSWER_FORM_GUESSED",
  "REFERENCE_CHANGED",
]);

export function Problems({ Foot, ...props }: PanelProps) {
  const { studio, services, form } = props;
  const id = useStudio(studio, (s) => s.id);
  const { errors, warnings, ignored, clues } = useFindings(studio, services);
  const clear = warnings.length === 0 && clues === 0;
  const [showIgnored, setShowIgnored] = useState(false);
  const setIgnored = (warning: Warning, on: boolean): void =>
    services.ignored.set(id, nameOfWarning(warning), on);
  const rows = (some: readonly Warning[], on: boolean) => (
    <ul className="flex flex-col gap-2">
      {some.map((warning) => (
        <Finding
          key={nameOfWarning(warning)}
          {...props}
          finding={warning}
          line={warningLine(warning)}
        >
          <Button variant="quietLink" onClick={() => setIgnored(warning, on)}>
            {on ? text.ignore : text.unignore}
          </Button>
        </Finding>
      ))}
    </ul>
  );
  return (
    <div className="sw-panel" data-form={form}>
      <div className="sw-top">
        <h2 className="m-0 text-body font-semibold">
          {Copy.studio.panels.problems.title}
        </h2>
        {errors.length === 0 && (
          <p className="m-0 text-ui text-text-muted">
            {clear ? text.clear : text.ready}
          </p>
        )}
      </div>
      <div className="sw-scroll flex flex-col gap-4 text-ui">
        {errors.length > 0 && (
          <section className="flex flex-col gap-2">
            <Heading name={text.errors} hint={text.errorsHint} />
            <ul className="flex flex-col gap-2">
              {errors.map((problem) => (
                <Finding
                  key={problem.code}
                  {...props}
                  finding={problem}
                  line={errorLine(problem)}
                />
              ))}
            </ul>
          </section>
        )}
        {!clear && (
          <section className="flex flex-col gap-2">
            <Heading name={text.warnings} hint={text.warningsHint} />
            {warnings.length > 0 && rows(warnings, true)}
            {clues > 0 && <ClueWarningsRow {...props} count={clues} />}
          </section>
        )}
        {ignored.length > 0 && (
          <section className="flex flex-col items-start gap-2">
            <Button
              variant="quietLink"
              aria-expanded={showIgnored}
              onClick={() => setShowIgnored(!showIgnored)}
            >
              {text.ignored({ count: ignored.length })}
            </Button>
            {showIgnored && rows(ignored, false)}
          </section>
        )}
      </div>
      {Foot !== undefined && (
        <div className="sw-foot">
          <Foot {...props} />
        </div>
      )}
    </div>
  );
}

/** The clues' own warnings: each is beside its clue, to be read and ignored there. */
function ClueWarningsRow({
  studio,
  layout,
  form,
  count,
}: PanelProps & { count: number }) {
  return (
    <ul>
      <li className="sw-finding">
        <span className="min-w-0 flex-1">{text.warning.clues({ count })}</span>
        <Button
          variant="quietLink"
          onClick={() => {
            goToPanel({ layout, form }, "clues", "review");
            readClues(studio, "warnings");
          }}
        >
          {text.show}
        </Button>
      </li>
    </ul>
  );
}

function Heading({ name, hint }: { name: string; hint: string }) {
  return (
    <div>
      <h3 className="m-0 text-ui font-semibold">{name}</h3>
      <p className="m-0 text-caption text-text-muted">{hint}</p>
    </div>
  );
}

function Finding({
  studio,
  layout,
  form,
  finding,
  line,
  children,
}: PanelProps & {
  finding: Problem | Warning;
  line: string;
  children?: ReactNode;
}) {
  const view = useStudio(studio, (s) => s.view);
  const places = placesOf(finding, view);
  const [at, setAt] = useState<number | null>(null);
  const show = (): void => {
    if (finding.code === "TITLE_MISSING")
      // The title is written in the bar over every panel.
      return document
        .querySelector<HTMLInputElement>(".st-title-field")
        ?.focus();
    if (finding.code === "THEME_ENTRY_NOT_IN_GRID")
      return goToPanel({ layout, form }, "themeEntries");
    const next = at === null || at + 1 >= places.length ? 0 : at + 1;
    const place = places[next];
    if (place === undefined) return;
    setAt(next);
    studio.session.set({
      cursor: place.square,
      area: null,
      ...(place.dir !== undefined && { direction: place.dir }),
    });
    if (ABOUT_CLUES.has(finding.code)) {
      goToPanel({ layout, form }, "clues");
      writeClue(studio);
    }
  };
  const shows =
    places.length > 0 ||
    finding.code === "TITLE_MISSING" ||
    finding.code === "THEME_ENTRY_NOT_IN_GRID";
  return (
    <li className="sw-finding">
      <span className="min-w-0 flex-1">{line}</span>
      <span className="flex shrink-0 items-baseline gap-3">
        {at !== null && places.length > 1 && (
          <span className="text-caption text-text-muted" role="status">
            <Figures>
              {text.showing({ index: at + 1, count: places.length })}
            </Figures>
          </span>
        )}
        {shows && (
          <Button variant="quietLink" onClick={show}>
            {text.show}
          </Button>
        )}
        {children}
      </span>
    </li>
  );
}

/** Errors every puzzle has until it is done. They are not news. */
const EXPECTED: ReadonlySet<string> = new Set([
  "SQUARE_EMPTY",
  "SUGGESTION_NOT_ACCEPTED",
  "CLUE_MISSING",
  "TITLE_MISSING",
]);
/** Long enough that a word being typed is not read out as a run of troubles. */
const SETTLE_MS = 900;

/**
 * Tells a screen reader of a new error or warning, once, wherever the maker is: the panel that
 * lists them may not be open. It draws nothing.
 */
export function ProblemsAnnouncer({
  studio,
  services,
}: {
  studio: StudioStore;
  services: Pick<StudioServices, "autofill" | "ignored" | "definitions">;
}) {
  const view = useStudio(studio, (s) => s.view);
  const { errors, warnings } = useFindings(studio, services);
  const trouble = useSource(services.autofill.survey, (s) =>
    s.status === "ready" && !s.behind ? s.survey.trouble : null,
  );
  const lines = [
    ...(trouble === null ? [] : [troubleText(trouble, namer(view))]),
    ...errors.filter(({ code }) => !EXPECTED.has(code)).map(errorLine),
    ...warnings.map(warningLine),
  ];
  const now = lines.join("\n");
  const told = useRef<ReadonlySet<string> | null>(null);
  const [said, setSaid] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      const all = now === "" ? [] : now.split("\n");
      const before = told.current;
      told.current = new Set(all);
      // What a puzzle opens with is for the panel to list, not to be read out.
      if (before !== null)
        setSaid(all.filter((line) => !before.has(line)).join(" "));
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [now]);
  return (
    <span className="sr-only" role="status">
      {said}
    </span>
  );
}
