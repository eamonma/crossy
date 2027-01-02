// Errors and warnings, the list in Review. It says first whether the puzzle can be published. If not,
// what is wrong comes before what is only unfinished, and what can be ignored comes last. A row is one
// press: it goes to its first place, and pressed again to the next.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronRightIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { useSource } from "../../grid/source";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import {
  adviceFor,
  errorLine,
  isWrong,
  isOfLook,
  nameOfProblem,
  nameOfWarning,
  namer,
  placesOf,
  readClues,
  troubleText,
  warningLine,
  writeClue,
} from "@crossy/studio-desk";
import { useStudio } from "../contracts";
import type {
  PanelProps,
  Problem,
  StudioServices,
  StudioStore,
  Warning,
} from "../contracts";
import { useFindings } from "./useFindings";
import { useStanding } from "../publishing/standing";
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
  const wrong = errors.filter(isWrong);
  const unfinished = errors.filter((error) => !isWrong(error));
  const { standing } = useStanding(studio, services.online);
  const [showIgnored, setShowIgnored] = useState(false);
  const setIgnored = (warning: Warning, on: boolean): void =>
    services.ignored.set(id, nameOfWarning(warning), on);
  const warningRows = (some: readonly Warning[], on: boolean) => (
    <Rows
      items={some}
      nameOf={nameOfWarning}
      draw={(warning) => (
        <Finding
          {...props}
          finding={warning}
          kind="warning"
          line={warningLine(warning)}
        >
          <Button variant="quietLink" onClick={() => setIgnored(warning, on)}>
            {on ? text.ignore : text.unignore}
          </Button>
        </Finding>
      )}
    />
  );
  const errorRows = (
    some: readonly Problem[],
    kind: "wrong" | "unfinished",
  ) => (
    <Rows
      items={some}
      nameOf={nameOfProblem}
      draw={(problem) => (
        <Finding
          {...props}
          finding={problem}
          kind={kind}
          line={errorLine(problem)}
          advice={adviceFor(problem)}
        />
      )}
    />
  );
  return (
    <div className="sw-panel" data-form={form}>
      <div className="sw-top">
        <Verdict
          kind={
            wrong.length > 0
              ? "wrong"
              : unfinished.length > 0
                ? "unfinished"
                : standing === "published"
                  ? "published"
                  : "ready"
          }
          line={
            errors.length > 0 ? text.toDoFirst({ count: errors.length }) : null
          }
        />
      </div>
      <div className="sw-scroll flex flex-col gap-5 text-ui">
        <Section name={text.errors} count={wrong.length}>
          {errorRows(wrong, "wrong")}
        </Section>
        <Section name={text.toFinish} count={unfinished.length}>
          {errorRows(unfinished, "unfinished")}
        </Section>
        <Section
          name={text.warnings}
          count={warnings.length + (clues > 0 ? 1 : 0)}
          quiet
        >
          {warningRows(warnings, true)}
          {clues > 0 && <ClueWarningsRow {...props} count={clues} />}
        </Section>
        {ignored.length > 0 && (
          <section className="flex flex-col items-start gap-2">
            <Button
              variant="quietLink"
              aria-expanded={showIgnored}
              onClick={() => setShowIgnored(!showIgnored)}
            >
              {text.ignored({ count: ignored.length })}
            </Button>
            {showIgnored && warningRows(ignored, false)}
          </section>
        )}
      </div>
      {(Foot !== undefined || props.layout.openExport !== undefined) && (
        <div className="sw-foot sw-foot-last">
          {Foot !== undefined && <Foot {...props} />}
          {props.layout.openExport !== undefined && (
            <Button
              variant="secondary"
              size="lg"
              onClick={props.layout.openExport}
            >
              {Copy.studioFiles.export.show}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Whether the puzzle can be published, and if not, how many things are in the way. Published and not
 * changed since, there is nothing to publish. */
function Verdict({
  kind,
  line,
}: {
  kind: "wrong" | "unfinished" | "ready" | "published";
  line: string | null;
}) {
  const done = kind === "ready" || kind === "published";
  return (
    // Keyed so that "Ready to publish" arrives, and a count that moves does not.
    <div
      className="sw-verdict"
      data-kind={done ? "ready" : kind}
      key={String(done)}
    >
      <Mark kind={done ? "ready" : kind} />
      <div className="min-w-0">
        <h2 className="m-0 text-lead font-semibold">
          {kind === "published"
            ? Copy.studioPublish.published.now
            : kind === "ready"
              ? text.ready
              : text.notReady}
        </h2>
        {line !== null && (
          <p className="m-0 text-ui text-text-muted">
            <Figures>{line}</Figures>
          </p>
        )}
      </div>
    </div>
  );
}

/** The grid's own marks (board/glyphs.tsx): a cross for an error, a ring for what is to finish, a dot
 * for a warning. The heading over the rows says each in words. */
function Mark({
  kind,
}: {
  kind: "wrong" | "unfinished" | "warning" | "ready";
}) {
  return (
    <svg viewBox="0 0 16 16" className="sw-mark" data-kind={kind} aria-hidden>
      {kind === "wrong" && (
        <>
          <circle cx="8" cy="8" r="8" />
          <path d="M5.4 5.4l5.2 5.2m0-5.2l-5.2 5.2" />
        </>
      )}
      {kind === "unfinished" && <circle cx="8" cy="8" r="6" />}
      {kind === "warning" && <circle cx="8" cy="8" r="3.5" />}
      {kind === "ready" && (
        <>
          <circle cx="8" cy="8" r="8" />
          <path d="M4.8 8.3l2.2 2.2 4.2-4.6" />
        </>
      )}
    </svg>
  );
}

function Section({
  name,
  count,
  quiet = false,
  children,
}: {
  name: string;
  count: number;
  quiet?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="sw-findings" data-quiet={quiet || undefined}>
      {count > 0 && (
        <h3>
          {name}
          <span>
            <Figures>{count.toLocaleString("en-US")}</Figures>
          </span>
        </h3>
      )}
      {children}
    </section>
  );
}

/** How long a row that is dealt with takes to go (panels.css). */
const LEAVES_MS = 200;
/** Rows, each of which closes when what it is about has been dealt with. */
function Rows<T>({
  items,
  nameOf,
  draw,
}: {
  items: readonly T[];
  nameOf: (item: T) => string;
  draw: (item: T) => ReactNode;
}) {
  const still = useReducedMotion();
  const [shown, setShown] = useState(items);
  const names = new Set(items.map(nameOf));
  const gone = shown.filter((item) => !names.has(nameOf(item)));
  const leaving = !still && gone.length > 0;
  // What is there now, with what has just gone where it was.
  const rows = leaving ? withGone(shown, items, nameOf) : items;
  useEffect(() => {
    if (!leaving) return setShown(items);
    const timer = setTimeout(() => setShown(items), LEAVES_MS);
    return () => clearTimeout(timer);
  }, [items, leaving]);
  if (rows.length === 0) return null;
  return (
    <ul>
      {rows.map((item) => {
        const name = nameOf(item);
        const going = !names.has(name);
        return (
          <li key={name} data-leaving={going || undefined} inert={going}>
            <div>{draw(item)}</div>
          </li>
        );
      })}
    </ul>
  );
}
function withGone<T>(
  before: readonly T[],
  now: readonly T[],
  nameOf: (item: T) => string,
): readonly T[] {
  const current = new Map(now.map((item) => [nameOf(item), item]));
  const kept = before.map((item) => current.get(nameOf(item)) ?? item);
  const had = new Set(before.map(nameOf));
  return [...kept, ...now.filter((item) => !had.has(nameOf(item)))];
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
      <li>
        <div className="sw-finding" data-kind="warning">
          <button
            type="button"
            className="sw-find"
            onClick={() => {
              goToPanel({ layout, form }, "clues", "review");
              readClues(studio, "warnings");
            }}
          >
            <Mark kind="warning" />
            <span className="sw-find-says">
              {text.warning.clues({ count })}
            </span>
            <ChevronRightIcon aria-hidden />
          </button>
        </div>
      </li>
    </ul>
  );
}

function Finding({
  studio,
  layout,
  form,
  finding,
  kind,
  line,
  advice,
  children,
}: PanelProps & {
  finding: Problem | Warning;
  kind: "wrong" | "unfinished" | "warning";
  line: string;
  /** Why, or what to do, where the line does not say as much. */
  advice?: string | undefined;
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
    if (finding.code === "NAME_FROM_FILE") return layout.openSettings?.();
    if (finding.code === "THEME_ENTRY_NOT_IN_GRID")
      return goToPanel({ layout, form }, "themeEntries");
    if (isOfLook(finding))
      return layout.openLook?.(
        finding.data?.board === undefined
          ? undefined
          : String(finding.data.board),
      );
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
      writeClue(studio);
      // The list keeps the keyboard, so the next press goes on to the next place.
      if (form === "desktop" && layout.read().panels.includes("clues"))
        layout.front("clues");
      else goToPanel({ layout, form }, "clues");
    }
  };
  const goes =
    places.length > 0 ||
    finding.code === "TITLE_MISSING" ||
    finding.code === "NAME_FROM_FILE" ||
    finding.code === "THEME_ENTRY_NOT_IN_GRID" ||
    (isOfLook(finding) && layout.openLook !== undefined);
  const body = (
    <>
      <Mark kind={kind} />
      <span className="sw-find-says">
        <span>{line}</span>
        {advice !== undefined && <small>{advice}</small>}
      </span>
    </>
  );
  return (
    <div className="sw-finding" data-kind={kind}>
      {goes ? (
        <button type="button" className="sw-find" onClick={show}>
          {body}
          {at !== null && places.length > 1 ? (
            <span className="sw-find-at" role="status">
              <Figures>
                {text.showing({
                  index: Math.min(at, places.length - 1) + 1,
                  count: places.length,
                })}
              </Figures>
            </span>
          ) : (
            <ChevronRightIcon aria-hidden />
          )}
        </button>
      ) : (
        <div className="sw-find">{body}</div>
      )}
      {children}
    </div>
  );
}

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
  services: Pick<
    StudioServices,
    "autofill" | "ignored" | "definitions" | "online"
  >;
}) {
  const { standing } = useStanding(studio, services.online);
  const view = useStudio(studio, (s) => s.view);
  const { errors, warnings } = useFindings(studio, services);
  const trouble = useSource(services.autofill.survey, (s) =>
    s.status === "ready" && !s.behind ? s.survey.trouble : null,
  );
  const lines = [
    ...(trouble === null ? [] : [troubleText(trouble, namer(view))]),
    // What every puzzle has until it is done is not news. That it is done is.
    ...errors.filter(isWrong).map(errorLine),
    ...(errors.length === 0 && standing !== "published" ? [text.ready] : []),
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
