// The top of the Fill panel: the word list on its way, autofill at work, how it ended, and why the
// grid can't be filled, with the fixes that were tried first.
import { useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import { useSource } from "../../grid/source";
import { CapsLabel } from "../../ui/primitives";
import { joinList } from "../../ui/listJoin";
import { keptText } from "../clues";
import { useStudio } from "../contracts";
import type {
  AutofillSession,
  EndedRun,
  Fix,
  RunKind,
  StudioStore,
  SurveyState,
} from "../contracts";
import { entryIn } from "../autofill";
import {
  buildText,
  endingText,
  errorText,
  fixText,
  troubleText,
} from "../fill/wording";
import { ReplayButton, SaidHere } from "../motion";
import { fixCost } from "./fixCost";
import { goToEntry, namer, nameOf } from "./useSelected";
import { Figures } from "../Figures";

const text = Copy.studioWords;

interface Parts {
  studio: StudioStore;
  autofill: AutofillSession;
}

export function FillRun({
  studio,
  autofill,
  only,
}: Parts & {
  /** Say nothing but how this kind of run is doing. */
  only?: RunKind;
}) {
  const survey = useSource(autofill.survey);
  const run = useSource(autofill.run);
  // Closing an ending is for that run alone.
  const [closed, setClosed] = useState<unknown>(null);

  if (only !== undefined && (run.status === "idle" || run.kind !== only))
    return null;
  if (survey.status !== "ready")
    return <WordListState state={survey} onRetry={autofill.retry} />;
  // Letters that wait for the animation are still, to anyone reading this, on their way.
  if (run.status === "working" || (run.status === "ended" && !run.placed))
    return <Working {...{ studio, autofill }} />;
  if (run.status === "ended" && !run.stale && closed !== run.trace)
    return (
      <Ended
        {...{ studio, autofill, run }}
        onClose={() => setClosed(run.trace)}
      />
    );
  const { trouble } = survey.survey;
  if (trouble === null || only !== undefined) return null;
  return <Trouble {...{ studio, autofill, survey }} />;
}

/** The word list, while it is not here. */
export function WordListState({
  state,
  onRetry,
}: {
  state: Exclude<SurveyState, { status: "ready" }>;
  onRetry: () => void;
}) {
  if (state.status === "failed")
    return (
      <Card tone="problem">
        <p className="m-0">{errorText(state.code)}</p>
        {state.code !== "unavailable" && (
          <Button variant="secondary" size="lg" onClick={onRetry}>
            {text.list.retry}
          </Button>
        )}
      </Card>
    );
  const percent = Math.round(state.share * 100);
  return (
    <Card>
      <p className="m-0 font-medium" role="status">
        {Copy.studioFill.loading}
      </p>
      <Bar share={state.share} label={text.list.loaded({ percent })} />
      <p className="m-0 text-text-muted">{text.list.loadingHint}</p>
    </Card>
  );
}

function Working({ autofill }: Parts) {
  const run = useSource(autofill.run);
  if (run.status === "idle") return null;
  const { kind, progress } = run;
  const { filled, entries } = progress;
  const building = kind === "build";
  return (
    <Card>
      <p className="m-0 font-medium" role="status">
        {building
          ? Copy.studioFill.build.progress
          : Copy.studioFill.progress.label}
      </p>
      {!building && entries > 0 && run.status === "working" && (
        <Bar
          share={filled / entries}
          label={Copy.studioFill.progress.count({ filled, entries })}
        />
      )}
      <Button variant="secondary" size="lg" onClick={autofill.stop}>
        {text.fill.stop}
      </Button>
      <SaidHere autofill={autofill} />
    </Card>
  );
}

function Ended({
  studio,
  autofill,
  run,
  onClose,
}: Parts & { run: EndedRun; onClose: () => void }) {
  const view = useStudio(studio, (s) => s.view);
  const editable = useStudio(studio, (s) => s.editable);
  const nameEntry = namer(view);
  const { ending, kind, result } = run;
  const { suggested } = view.slices;
  const toAccept = [...run.letters.keys()].some((q) => suggested.has(q));
  const hardest = result !== null && "hardest" in result ? result.hardest : [];
  const says = run.gridChanged
    ? text.fill.gridChanged
    : run.error !== null
      ? errorText(run.error)
      : result === null
        ? text.fill.gridChanged
        : "patterns" in result
          ? buildText(result, toAccept)
          : endingText(result, nameEntry, toAccept);
  const goesOn =
    ending === "ranOutOfTime" || (ending === "stopped" && !run.gridChanged);
  const names = hardest.slice(0, 3).map(nameEntry).filter(Boolean);
  return (
    <Card tone={ending === "cannotBeFilled" ? "problem" : "plain"}>
      <p className="m-0" role="status">
        {says}
      </p>
      {ending !== "filled" && names.length > 1 && (
        <p className="m-0 text-text-muted">
          {text.fill.hardest({ entries: joinList(names) })}
        </p>
      )}
      {ending === "cannotBeFilled" && kind === "fill" && (
        <Fixes {...{ studio, autofill }} />
      )}
      <div className="flex flex-wrap items-center gap-3">
        {(goesOn || ending === "failed") && (
          <Button
            variant="secondary"
            size="lg"
            disabled={!editable}
            onClick={autofill.resume}
          >
            {goesOn && kind === "fill" ? text.fill.more : text.fill.again}
          </Button>
        )}
        <ReplayButton autofill={autofill} />
        <Button variant="quietLink" onClick={onClose}>
          {text.dismiss}
        </Button>
      </div>
    </Card>
  );
}

/** The grid can't be filled as it stands, before anyone ran autofill. */
function Trouble({
  studio,
  autofill,
  survey,
}: Parts & { survey: Extract<SurveyState, { status: "ready" }> }) {
  const view = useStudio(studio, (s) => s.view);
  const fixes = useSource(autofill.fixes);
  const { stuck, trouble } = survey.survey;
  const entry = stuck === null ? undefined : entryIn(view, stuck);
  return (
    <Card tone="problem">
      <p className="m-0">{troubleText(trouble!, namer(view))}</p>
      {fixes.status !== "idle" && <Fixes {...{ studio, autofill }} />}
      <div className="flex flex-wrap items-center gap-3">
        {fixes.status === "idle" && (
          <Button variant="secondary" size="lg" onClick={autofill.findFixes}>
            {text.fill.findFixes}
          </Button>
        )}
        {entry !== undefined && (
          <Button
            variant="quietLink"

            onClick={() => goToEntry(studio, entry)}
          >
            {text.entry.goTo({ entry: nameOf(entry) })}
          </Button>
        )}
      </div>
    </Card>
  );
}

function Fixes({ studio, autofill }: Parts) {
  const { status, list } = useSource(autofill.fixes);
  if (status === "idle") return null;
  return (
    <section aria-label={text.fill.fixes.title} className="flex flex-col gap-2">
      {list.length > 0 && (
        <h3 className="m-0">
          <CapsLabel>{text.fill.fixes.title}</CapsLabel>
        </h3>
      )}
      <ul className="sw-fixes">
        {list.map((fix, i) => (
          <li key={i}>
            <FixButton {...{ studio, autofill, fix }} />
          </li>
        ))}
      </ul>
      <p className="m-0 text-text-muted" role="status">
        {status === "looking"
          ? text.fill.fixes.looking
          : list.length === 0
            ? text.fill.fixes.none
            : ""}
      </p>
    </section>
  );
}

function FixButton({ studio, autofill, fix }: Parts & { fix: Fix }) {
  const view = useStudio(studio, (s) => s.view);
  const document = useStudio(studio, (s) => s.document);
  const editable = useStudio(studio, (s) => s.editable);
  const cost = fixCost(fix, view, document);
  const costs = [
    cost.letters > 0 && text.fill.fixes.refill({ count: cost.letters }),
    cost.themeEntries.length > 0 &&
      text.fill.fixes.themeEntry({ count: cost.themeEntries.length }),
    keptText(cost.clued),
  ].filter((part) => typeof part === "string");
  return (
    <button
      type="button"
      className="sw-fix"
      disabled={!editable}
      onClick={() => autofill.applyFix(fix)}
    >
      <span className="font-medium">
        {fixText(
          fix,
          namer(view),
          (square) => view.slices.letters.get(square) ?? "",
        )}
      </span>
      {costs.length > 0 && (
        <span className="text-text-muted">{costs.join(" ")}</span>
      )}
    </button>
  );
}

function Bar({ share, label }: { share: number; label: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="sw-bar" aria-hidden>
        <div style={{ transform: `scaleX(${share})` }} />
      </div>
      <p className="m-0 text-text-muted">
        <Figures>{label}</Figures>
      </p>
    </div>
  );
}

function Card({
  tone = "plain",
  children,
}: {
  tone?: "plain" | "problem";
  children: ReactNode;
}) {
  return (
    <div className="sw-card" data-tone={tone}>
      {children}
    </div>
  );
}
