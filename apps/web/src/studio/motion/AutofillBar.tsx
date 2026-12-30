// The bar under the grid while autofill works, when it has ended, and while a run is played again:
// what is happening in a sentence, and what can be done about it. What it says is also spoken, once
// each, and never faster than it can be heard.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { Cross2Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Copy as Shared } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { useSource } from "../../grid/source";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { useStudio } from "../contracts";
import type {
  AutofillSession,
  EndedRun,
  Place,
  RunState,
  StudioStore,
  TraceLog,
} from "../contracts";
import { buildText, endingText, errorText, filledText } from "../fill/wording";
import type { Conductor, Showing } from "./conductor";
import { Told } from "./replay/Beside";
import { Controls } from "./replay/Controls";
import type { Replay } from "./replay/replay";
import { StepLog } from "./stepLog";
import { Figures } from "../Figures";

const words = Copy.studioMotion;

export function AutofillBar({
  studio,
  session,
  conductor,
  onShowFill,
  under = "grid",
  replay: replayHere = "sentence",
}: {
  studio: StudioStore;
  session: AutofillSession;
  conductor: Conductor;
  onShowFill?: (() => void) | undefined;
  /** `tabs`: a phone, where it stands in place of what is under the tabs. */
  under?: "grid" | "tabs";
  /** How much of a replay is here: its controls, with the sentence, or all of what it says. The rest
   * is beside the grid. */
  replay?: "nothing" | "controls" | "sentence" | "whole";
}) {
  const run = useSource(session.run);
  const showing = useSource(conductor.showing);
  const still = useReducedMotion();
  const suggested = useStudio(studio, (s) => s.view.slices.suggested);
  // As they were when the letters went in: accepting one does not change how many were filled.
  const filled = useMemo(() => suggestedIn(run, studio), [run, studio]);
  const [closed, setClosed] = useState<RunState | null>(null);
  const steps = useSource(conductor.steps);
  const elsewhere = useSource(conductor.saidElsewhere);
  const bar = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setClosed(session.run.read());
    conductor.steps.set(false);
  }, [session, conductor]);

  const replaying = showing.show === "replay" && !showing.leaving;
  const mode = modeOf(run, showing, closed, elsewhere > 0 && !steps, still);
  useFocusKept(bar, replaying ? "replay" : mode);
  useClosedByGoingOn(under === "tabs" && mode === "ended", close);

  let spoken = "";
  let body: ReactNode = null;
  if (replaying) body = null;
  else if (mode === "working" && run.status === "working") {
    const [label, count] = working(run);
    spoken = label;
    body = (
      <>
        <Said
          label={label}
          more={
            showing.show === "live" && showing.heat
              ? `${count} ${words.animation.heatKey}`
              : count
          }
        />
        {still && <StepsButton conductor={conductor} />}
        <Button variant="outline" size="lg" onClick={session.stop}>
          {words.bar.stop}
        </Button>
      </>
    );
  } else if (
    mode === "arriving" &&
    showing.show === "first" &&
    run.status !== "idle"
  ) {
    const label = arriving(showing, run);
    spoken = label;
    body = (
      <>
        <Said label={label} />
        <Button variant="outline" size="lg" onClick={conductor.skip}>
          {words.bar.skip}
        </Button>
      </>
    );
  } else if (mode === "ended" && run.status === "ended") {
    spoken = endedText(run, studio, {
      count: filled.length,
      toAccept: filled.some((q) => suggested.has(q)),
    });
    body = (
      <>
        <Said label={spoken} />
        <WayOn run={run} session={session} onShowFill={onShowFill} />
        {run.replayable && still && <StepsButton conductor={conductor} />}
        {run.replayable && (
          <Button variant="outline" size="lg" onClick={conductor.replay}>
            {words.bar.replay}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={words.bar.close}
          onClick={close}
        >
          <Cross2Icon />
        </Button>
      </>
    );
  }
  const log = run.status === "idle" ? null : run.trace;
  // A phone's keys stay in reach under a line of news. A search being watched, a list, or a problem
  // to deal with takes the whole place.
  const line =
    !replaying &&
    !steps &&
    (mode === "ended"
      ? run.status === "ended" && run.ending === "filled"
      : showing.show !== "first");
  return (
    <div
      className="st-autofill"
      data-autofill-bar
      data-under={under}
      data-takes={
        replaying
          ? replayHere === "nothing"
            ? undefined
            : "place"
          : body === null
            ? undefined
            : line
              ? "line"
              : "place"
      }
      ref={bar}
    >
      {/* Always there, so what arrives in it is heard. A replay says its own. */}
      {!replaying && (
        <p className="sr-only" role="status">
          {spoken}
        </p>
      )}
      {replaying && replayHere !== "nothing" && (
        <ReplayHere
          replay={showing.replay}
          says={replayHere}
          onEnd={conductor.skip}
        />
      )}
      {body !== null && (
        <section className="st-autofill-card" aria-label={words.bar.name}>
          {steps && log !== null && !replaying && (
            <Steps log={log} busy={run.status === "working"} />
          )}
          <div className="st-autofill-row">{body}</div>
        </section>
      )}
    </div>
  );
}

/** What to do about a run that did not fill the grid. */
function WayOn({
  run: { ending, kind },
  session,
  onShowFill,
}: {
  run: EndedRun;
  session: AutofillSession;
  onShowFill: (() => void) | undefined;
}) {
  if (ending === "filled") return null;
  if (ending === "cannotBeFilled")
    return kind === "build" || onShowFill === undefined ? null : (
      <Button variant="secondary" size="lg" onClick={onShowFill}>
        {words.bar.fixes}
      </Button>
    );
  const { more, again } = Copy.studioWords.fill;
  return (
    <Button variant="secondary" size="lg" onClick={session.resume}>
      {ending !== "failed" && kind === "fill" ? more : again}
    </Button>
  );
}

type Mode = "none" | "working" | "arriving" | "ended";
function modeOf(
  run: RunState,
  showing: Showing,
  closed: RunState | null,
  /** The Fill panel says it, where it can be seen. */
  elsewhere: boolean,
  still: boolean,
): Mode {
  if (run.status === "working") {
    if (showing.show === "nothing") return "none";
    // The first search keeps its bar from start to end, so the grid does not move while it plays.
    // The heat map's key and the list of steps are only here.
    const only =
      showing.show === "first" ||
      (showing.show === "live" && showing.heat) ||
      still;
    return elsewhere && !only ? "none" : "working";
  }
  if (run.status !== "ended") return "none";
  // Until the letters are in, nothing says how it ended.
  if (!run.placed) return showing.show === "first" ? "arriving" : "none";
  const over = run === closed || run.stale || run.gridChanged;
  return over || elsewhere ? "none" : "ended";
}

/** Every theme entry was in the grid already, so none is being placed. */
function placesNone({ trace }: Pick<EndedRun, "trace">): boolean {
  const open = trace.chunks[0]?.open;
  return (
    open !== undefined &&
    "themeEntries" in open &&
    open.themeEntries.length === 0
  );
}

function working(
  run: Extract<RunState, { status: "working" }>,
): [string, string] {
  const { filled, entries, arrangements } = run.progress;
  if (run.kind === "build")
    return placesNone(run)
      ? [Copy.studioFill.build.progress, ""]
      : [
          words.bar.placing,
          arrangements > 0 ? words.bar.tried({ count: arrangements }) : "",
        ];
  return [
    Copy.studioFill.progress.label,
    entries > 0 ? Copy.studioFill.progress.count({ filled, entries }) : "",
  ];
}

function arriving(
  { stage }: Extract<Showing, { show: "first" }>,
  run: Pick<EndedRun, "trace">,
): string {
  switch (stage) {
    case "waiting":
    case "trying":
    case "placing":
      return placesNone(run)
        ? Copy.studioFill.build.progress
        : words.bar.placing;
    case "blackSquares":
      return words.bar.blackSquares;
    default:
      return words.bar.letters;
  }
}

/** Which letters a run put in as suggestions. The theme entries in a grid it made are the maker's,
 * not its own. */
const suggestedIn = (run: RunState, studio: StudioStore): number[] =>
  run.status === "ended" && run.placed
    ? [...run.letters.keys()].filter((q) =>
        studio.read().view.slices.suggested.has(q),
      )
    : [];

function endedText(
  run: EndedRun,
  studio: StudioStore,
  { count, toAccept }: { count: number; toAccept: boolean },
): string {
  if (run.error !== null) return errorText(run.error);
  if (run.ending === "filled" && count > 0)
    return filledText(Copy.studioFill.ending.filled({ count }), toAccept);
  if (run.result === null) return "";
  if ("pattern" in run.result) return buildText(run.result, toAccept);
  return endingText(run.result, (place) => nameOf(studio, place), toAccept);
}

function nameOf(studio: StudioStore, { dir, row, col }: Place): string {
  const { entries, slices } = studio.read().view;
  const square = row * slices.shape.cols + col;
  const entry = entries.find((e) => e.dir === dir && e.squares[0] === square);
  return entry === undefined
    ? ""
    : Shared.solve.clueName({ number: entry.number, direction: dir });
}

function Said({ label, more = "" }: { label: string; more?: string }) {
  return (
    <p className="st-autofill-said">
      <Figures>{label}</Figures>
      {more !== "" && (
        <span className="st-autofill-more">
          {" "}
          <Figures>{more}</Figures>
        </span>
      )}
    </p>
  );
}

/** A replay under the grid. */
function ReplayHere({
  replay,
  says,
  onEnd,
}: {
  replay: Replay;
  says: "controls" | "sentence" | "whole";
  onEnd: () => void;
}) {
  const state = useSource(replay.state);
  return (
    <section
      className="rp-here"
      data-says={says}
      data-replay-part
      aria-label={words.replay.label}
    >
      <Controls {...{ replay, state, onEnd }} says={says === "sentence"} />
      {says === "whole" && (
        <div className="rp-under">
          <Told {...{ replay, state }} withList />
        </div>
      )}
    </section>
  );
}

function StepsButton({ conductor }: { conductor: Conductor }) {
  const open = useSource(conductor.steps);
  return (
    <Button
      variant="ghost"
      size="lg"
      aria-expanded={open}
      onClick={() => conductor.steps.set(!open)}
    >
      {open ? words.steps.hide : words.steps.show}
    </Button>
  );
}

/** The most lines listed, and how often the list is made again while autofill works. */
const LINES = 200;
const LIST_MS = 600;

function Steps({ log, busy }: { log: TraceLog; busy: boolean }) {
  const [reader] = useState(() => new StepLog());
  const read = useCallback(() => {
    reader.read(log);
    return reader.lines(LINES);
  }, [reader, log]);
  const [{ head, left, tail }, setLines] = useState(read);
  useEffect(() => {
    if (!busy) return setLines(read());
    const timer = setInterval(() => setLines(read()), LIST_MS);
    return () => clearInterval(timer);
  }, [busy, read]);
  return (
    // It scrolls, so a keyboard has to be able to stand in it.
    <ol className="st-steps" aria-label={words.steps.name} tabIndex={0}>
      {head.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
      {left > 0 && (
        <li className="st-steps-left">{words.steps.left({ count: left })}</li>
      )}
      {tail.map((line, i) => (
        <li key={`last${i}`}>{line}</li>
      ))}
    </ol>
  );
}

/** On a phone the news of an ending goes when the maker goes on: another tab, or the grid. The Fill
 * panel still has it. */
function useClosedByGoingOn(on: boolean, close: () => void) {
  useEffect(() => {
    if (!on) return;
    const onPress = ({ target }: Event) => {
      if (
        target instanceof Element &&
        target.closest('.st-phone-tabs, [data-panel="grid"]') !== null
      )
        close();
    };
    // On the way down, so the press that ended a search does not also end the news of it.
    document.addEventListener("pointerdown", onPress);
    return () => document.removeEventListener("pointerdown", onPress);
  }, [on, close]);
}

/** The button that was pressed may be gone from the next bar, so the keyboard goes to that bar's
 * first, or back to the grid when there is no bar. A replay takes the keyboard wherever it was
 * started from, and gives it back. */
function useFocusKept(
  bar: React.RefObject<HTMLDivElement | null>,
  mode: Mode | "replay",
) {
  const inside = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = bar.current;
    if (el === null) return;
    // A button that is taken away tells nobody it lost the focus, so this is set by where the focus
    // goes and not by its leaving.
    const follow = ({ target }: Event) => {
      inside.current = target instanceof Node && el.contains(target);
    };
    document.addEventListener("focusin", follow);
    document.addEventListener("pointerdown", follow, true);
    return () => {
      document.removeEventListener("focusin", follow);
      document.removeEventListener("pointerdown", follow, true);
    };
  }, [bar]);
  useLayoutEffect(() => {
    const el = bar.current;
    if (el === null) return;
    const { activeElement } = document;
    if (mode === "replay") {
      if (
        activeElement instanceof HTMLElement &&
        activeElement !== document.body
      )
        opener.current = activeElement;
    } else if (!inside.current || el.contains(activeElement)) return;
    const first = el.querySelector<HTMLElement>("button:not(:disabled)");
    if (mode !== "replay" && opener.current?.isConnected === true) {
      const back = opener.current;
      opener.current = null;
      // A panel that went quiet comes back with this same change, and a button in it can be
      // reached once its own fade has begun: in the frame after next.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => back.focus({ preventScroll: true })),
      );
      return;
    }
    if (first !== null) return first.focus({ preventScroll: true });
    (el.closest(".st-work") ?? el.parentElement)
      ?.querySelector<HTMLElement>('[role="grid"]')
      ?.focus({ preventScroll: true });
  }, [bar, mode]);
}
