// Decides what the grid shows while autofill works and when its letters go in. It lives outside
// React: the session tells it what the search is doing, the canvas asks it for the next frame, and
// components read one small state that changes a few times a run.
import { createSource } from "../../grid/source";
import type { MutableSource, Source } from "../../grid/source";
import type {
  AutofillSession,
  PreferenceStore,
  RunState,
  StudioStore,
} from "../contracts";
import { suggestedIn } from "@crossy/studio-desk";
import { FirstSearch } from "./firstSearch";
import type { Stage } from "./firstSearch";
import { Following } from "./following";
import { createPainter } from "./paint";
import type { Painter } from "./paint";
import { Replay } from "./replay/replay";
import { Run } from "./replay/run";
import type { Scene } from "./scene";

/** Something being drawn over the grid. */
export interface Drawing {
  /** It is the whole grid, not letters over one that is there. */
  readonly whole: boolean;
  /** Move it on by `ms`. */
  tick(ms: number): void;
  /** What draws it on this canvas. */
  painter(on: CanvasRenderingContext2D): Painter;
}
/** A drawing of a scene. */
export const drawingOf = (
  scene: Scene,
  whole: boolean,
  tick: (ms: number) => void,
): Drawing => ({
  whole,
  tick,
  painter: (on) => createPainter(on, scene, { whole }),
});

interface Drawn {
  readonly drawing: Drawing;
  /** The puzzle holds the same picture now, and the drawing is on its way out. */
  readonly leaving: boolean;
}
export type Showing =
  | { readonly show: "nothing" }
  /** Autofill has been at work a while, and nothing is drawn: the bar alone says so. */
  | { readonly show: "waiting" }
  | ({ readonly show: "first"; readonly stage: Stage } & Drawn)
  | ({ readonly show: "live"; readonly heat: boolean } & Drawn)
  | ({ readonly show: "replay"; readonly replay: Replay } & Drawn);

const NOTHING: Showing = { show: "nothing" };
const WAITING: Showing = { show: "waiting" };
/** A fill quicker than this is over before anything could be seen of it. */
const QUICK_MS = 250;
/** A frame that took longer than this is counted as this long, so nothing jumps after a stall. */
const LONGEST_FRAME = 50;

export interface Conductor {
  readonly showing: Source<Showing>;
  /** The list of what the last run did is open. */
  readonly steps: MutableSource<boolean>;
  /** "How autofill works" is open. */
  readonly explaining: MutableSource<boolean>;
  /** How many places on the page, outside the bar, say how the last run ended. While one does, the
   * bar does not say it over again. */
  readonly saidElsewhere: MutableSource<number>;
  /** Start listening to the session. Returns how to stop. */
  open(): () => void;
  /** End what is showing now. The letters go in at once if they are here. */
  skip(): void;
  /** Play the last run again. Does nothing when the grid is not the one it filled. */
  replay(): void;
  /** The drawing has faded out. */
  gone(): void;
}

export interface ConductorDeps {
  readonly studio: Pick<StudioStore, "read">;
  readonly session: AutofillSession;
  readonly preferences: PreferenceStore;
  /** The person asked their system for less motion. Read when a run starts. */
  readonly still: () => boolean;
}

type Working = Extract<RunState, { status: "working" }>;

export function createConductor(deps: ConductorDeps): Conductor {
  const { studio, session } = deps;
  const showing: MutableSource<Showing> = createSource<Showing>(NOTHING);
  const steps = createSource(false);
  const explaining = createSource(false);
  const saidElsewhere = createSource(0);
  let place: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let atWork = false;
  /** The maker's own letters when the run began: the ones it did not touch. */
  let own: ReadonlyMap<number, string> = new Map();

  /** The drawing has done its part: let it fade from over the grid. */
  const leave = () => {
    clearTimeout(timer);
    const now = showing.read();
    if (now.show === "replay") now.replay.close();
    if (!("drawing" in now)) showing.set(NOTHING);
    else if (!now.leaving) showing.set({ ...now, leaving: true });
  };
  /** Put the letters in, and let the drawing that is over them go. */
  const land = () => {
    const put = place;
    place = null;
    put?.();
    leave();
  };

  const ownLetters = (run: Working): ReadonlyMap<number, string> => {
    const state = studio.read();
    const { letters, suggested } = state.view.slices;
    const free =
      run.kind === "build"
        ? suggested
        : suggestedIn(state, run.squares ?? undefined);
    return new Map([...letters].filter(([q]) => !free.has(q)));
  };

  const first = (run: Working): Showing => {
    const { shape } = studio.read().view.slices;
    const search = new FirstSearch(shape, run.kind, run.trace, own);
    const drawing = drawingOf(search.scene, search.whole, (ms) => {
      const state = session.run.read();
      search.tick(
        Math.min(ms, LONGEST_FRAME),
        state.status === "ended" ? state.ending : null,
      );
      const now = showing.read();
      if (now.show !== "first" || now.leaving) return;
      if (search.stage === "done") land();
      else if (search.stage !== now.stage)
        showing.set({ ...now, stage: search.stage });
    });
    return { show: "first", stage: search.stage, drawing, leaving: false };
  };

  const live = (run: Working): Showing => {
    const { autofillAnimation } = deps.preferences.read();
    if (deps.still() || autofillAnimation === "none") return WAITING;
    // A grid being made has no entries to count words for, so it is drawn the one way.
    const heat = autofillAnimation === "heatMap" && run.kind === "fill";
    const { shape } = studio.read().view.slices;
    const drawing =
      run.kind === "build"
        ? new FirstSearch(shape, "build", run.trace, own)
        : new Following(shape, run.trace, own, heat);
    return {
      show: "live",
      heat,
      leaving: false,
      drawing: drawingOf(drawing.scene, run.kind === "build", (ms) =>
        drawing.tick(Math.min(ms, LONGEST_FRAME), null),
      ),
    };
  };

  const hear = () => {
    const run = session.run.read();
    if (run.status === "working") {
      if (atWork) return;
      atWork = true;
      steps.set(false);
      place = null;
      own = ownLetters(run);
      const { autofillAnimation } = deps.preferences.read();
      if (run.first && !deps.still() && autofillAnimation !== "none") {
        showing.set(first(run));
        return;
      }
      showing.set(NOTHING);
      timer = setTimeout(() => showing.set(live(run)), QUICK_MS);
      return;
    }
    atWork = false;
    if (run.status !== "ended") return;
    if (run.gridChanged) {
      clearTimeout(timer);
      showing.set(NOTHING);
      return;
    }
    const now = showing.read();
    // The letters are in, by our hand or the session's own; or the grid is not that run's now.
    const over = now.show === "replay" ? run.stale : run.placed;
    if (!over) return;
    // A search that found nothing plays its way out; one that did has nothing left to show.
    if (now.show === "first" && run.ending !== "filled") return;
    place = null;
    leave();
  };

  const replay = () => {
    const run = session.run.read();
    if (run.status !== "ended" || !run.replayable || !run.placed || run.stale)
      return;
    const { shape, themeSquares } = studio.read().view.slices;
    const played = new Replay(
      new Run(shape, run.trace, {
        own,
        area: run.squares,
        theme: [...themeSquares].filter((q) => own.has(q)),
      }),
      { ask: session.explainStep, still: deps.still() },
    );
    showing.set({
      show: "replay",
      replay: played,
      leaving: false,
      drawing: {
        whole: run.kind === "build",
        tick: (ms) => played.tick(Math.min(ms, LONGEST_FRAME)),
        painter: played.painter,
      },
    });
  };

  return {
    showing,
    steps,
    explaining,
    saidElsewhere,
    replay,
    open() {
      const stopHearing = session.run.subscribe(hear);
      const stopPresenting = session.present((given) => {
        place = given;
        if (showing.read().show !== "first") land();
      });
      hear();
      return () => {
        stopHearing();
        stopPresenting();
        clearTimeout(timer);
        atWork = false;
        showing.set(NOTHING);
      };
    },
    skip() {
      if (session.run.read().status === "ended") land();
      else showing.set(WAITING);
    },
    gone: () => showing.set(NOTHING),
  };
}

const made = new WeakMap<AutofillSession, Conductor>();
/** The open puzzle's conductor: one for each session, made when it is first asked for. */
export function conductorOf(deps: Omit<ConductorDeps, "still">): Conductor {
  let conductor = made.get(deps.session);
  if (conductor === undefined) {
    conductor = createConductor({
      ...deps,
      still: () =>
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
    made.set(deps.session, conductor);
  }
  return conductor;
}

/** The conductor of this session, or null before the board has made one. */
export const conductorFor = (session: AutofillSession): Conductor | null =>
  made.get(session) ?? null;
