// What autofill says of itself, for any place that says it: at work, how a run ended, and why the grid
// cannot be filled as it stands.
import { Copy } from "@crossy/copy/studio";
import type {
  AutofillSession,
  EndedRun,
  PuzzleView,
  RunState,
  StudioStore,
} from "../contracts";
import {
  buildText,
  endingText,
  errorText,
  filledText,
  troubleText,
} from "../fill/wording";
import { namer } from "../names";
import type { Standing } from "../says";
import type { Source } from "../source";

const { bar } = Copy.studioMotion;
const { fill } = Copy.studioWords;

type Working = Extract<RunState, { status: "working" }>;

/** Every theme entry was in the grid already, so none is being placed. */
export function placesNone({ trace }: Pick<EndedRun, "trace">): boolean {
  const open = trace.chunks[0]?.open;
  return (
    open !== undefined &&
    "themeEntries" in open &&
    open.themeEntries.length === 0
  );
}

/** What a run is doing, and how far it is. Told by the run, not by the step the maker is in. */
export function workingWords(run: Working): {
  readonly label: string;
  readonly more: string;
} {
  const { filled, entries, arrangements } = run.progress;
  if (run.kind === "build")
    return placesNone(run)
      ? { label: Copy.studioFill.build.progress, more: "" }
      : {
          label: bar.placing,
          more: arrangements > 0 ? bar.tried({ count: arrangements }) : "",
        };
  const { label, count } = Copy.studioFill.progress;
  return { label, more: entries > 0 ? count({ filled, entries }) : "" };
}

/** Which letters a run put in as suggestions. The theme entries in a grid it made are the maker's,
 * not its own. */
export const suggestedByRun = (
  run: RunState,
  { slices }: Pick<PuzzleView, "slices">,
): number[] =>
  run.status === "ended" && run.placed
    ? [...run.letters.keys()].filter((square) => slices.suggested.has(square))
    : [];

/** How a run ended. `count`: the letters it put in as suggestions. `toAccept`: one of them still is. */
export function endedWords(
  run: EndedRun,
  view: Pick<PuzzleView, "entries">,
  { count, toAccept }: { readonly count: number; readonly toAccept: boolean },
): string {
  if (run.error !== null) return errorText(run.error);
  if (run.ending === "filled" && count > 0)
    return filledText(Copy.studioFill.ending.filled({ count }), toAccept);
  if (run.result === null) return "";
  if ("pattern" in run.result) return buildText(run.result, toAccept);
  return endingText(run.result, namer(view), toAccept);
}

/** Go on with a run that stopped short, or try again. Null when there is nothing to go on with. */
export function wayOn({ ending, kind }: EndedRun): string | null {
  if (ending === "filled" || ending === "cannotBeFilled") return null;
  return ending !== "failed" && kind === "fill" ? fill.more : fill.again;
}

/** The run in hand while it works, then how it ended, for as long as the grid is as the run left it. */
export function runSays(
  { run, stop, resume }: AutofillSession,
  studio: Pick<StudioStore, "read" | "subscribe">,
): Source<Standing | null> {
  /** Counted as the letters went in: accepting one does not change how many were filled. */
  let filled: { readonly of: RunState; readonly squares: number[] } | null =
    null;
  return {
    read() {
      const state = run.read();
      if (state.status === "idle") return null;
      const { view } = studio.read();
      if (filled?.of !== state)
        filled = { of: state, squares: suggestedByRun(state, view) };
      if (state.status === "working") {
        const { label, more } = workingWords(state);
        return {
          text: more === "" ? label : `${label} ${more}`,
          way: { label: bar.stop, run: stop },
        };
      }
      // Until the letters are in, nothing says how it ended.
      if (!state.placed || state.stale || state.gridChanged) return null;
      const text = endedWords(state, view, {
        count: filled.squares.length,
        toAccept: filled.squares.some((s) => view.slices.suggested.has(s)),
      });
      const on = wayOn(state);
      return text === ""
        ? null
        : {
            text,
            news: true,
            // Accepting the last of its words changes what it says, and not what it is.
            of: state.result ?? state.trace,
            ...(on !== null && { way: { label: on, run: resume } }),
          };
    },
    subscribe(listener) {
      const stops = [run.subscribe(listener), studio.subscribe(listener)];
      return () => stops.forEach((each) => each());
    },
  };
}

/** Why the grid cannot be filled as it is now, before anyone runs autofill. Null while a run says it, and
 * while the grid has moved on from what was found. */
export function troubleSays(
  { survey, run }: AutofillSession,
  studio: Pick<StudioStore, "read" | "subscribe">,
): Source<Standing | null> {
  return {
    read() {
      const now = survey.read();
      const { status } = run.read();
      if (now.status !== "ready" || now.behind || status === "working")
        return null;
      const { trouble } = now.survey;
      const { view } = studio.read();
      if (trouble === null || now.view.slices.pattern !== view.slices.pattern)
        return null;
      const running = run.read();
      if (running.status === "ended" && !running.stale) return null;
      return { text: troubleText(trouble, namer(view)) };
    },
    subscribe(listener) {
      const stops = [survey.subscribe(listener), run.subscribe(listener)];
      return () => stops.forEach((each) => each());
    },
  };
}
