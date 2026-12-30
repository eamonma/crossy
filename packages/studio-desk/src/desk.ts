// An open puzzle being worked on: the store its owner opened, with everything a maker's press goes
// through. A change that did not go in is said, what left the grid is said, and Undo ends a search
// before it takes anything back (design/studio/DESK.md).
import { Copy } from "@crossy/copy/studio";
import { leftTheGrid } from "@crossy/studio";
import type { Step } from "@crossy/studio";
import { refusal } from "./actions/refusal";
import { createTimeline } from "./actions/timeline";
import type { Timeline, Undoable } from "./actions/timeline";
import { whereChanged } from "./actions/whereChanged";
import { createAutofillSession } from "./autofill/session";
import type { AutofillDeps, OwnedAutofillSession } from "./autofill/session";
import { entryAsk } from "./board/asking";
import type { DeskAction, PuzzleView, StudioStore } from "./contracts";
import { joinList } from "./listJoin";
import { nameOf } from "./names";
import { createSays } from "./says";
import type { Says, Standing } from "./says";
import type { Source } from "./source";
import type { OwnedStudioStore } from "./store/studioStore";

export interface DeskDeps extends Omit<AutofillDeps, "studio"> {
  readonly store: OwnedStudioStore;
  /** Other things with steps of their own, such as a layout: one Undo takes back whichever came last. */
  readonly also?: readonly Undoable[];
}

export interface Desk {
  /** The puzzle, as everything that reads or changes it should have it. */
  readonly studio: StudioStore;
  readonly autofill: OwnedAutofillSession;
  readonly timeline: Timeline;
  readonly says: Says;
  /** Run a command, or say why it cannot. False when it did not run. */
  do<Context>(action: DeskAction<Context>, context: Context): boolean;
  /** Begin following the grid. Returns how to stop. */
  open(): () => void;
}

export function createDesk({ store, also = [], ...deps }: DeskDeps): Desk {
  const autofill = createAutofillSession({ ...deps, studio: store });
  const { session } = store;

  /** A step is being taken back or put back, which nobody needs to be told of. */
  let moving = false;
  /** Take a step back or forward, and the cursor to what it changed. */
  function follow(which: "undo" | "redo"): void {
    autofill.halt();
    const step: Step | undefined = store.history()[which].at(-1);
    moving = true;
    try {
      store[which]();
    } finally {
      moving = false;
    }
    if (step === undefined) return;
    const to = whereChanged(step.changes, store.read().view, session.read());
    if (to !== null) session.set(to);
  }
  const stepAt = (which: "undo" | "redo"): number | null =>
    store.read().editable ? (store.history()[which].at(-1)?.at ?? null) : null;
  const steps = createTimeline([
    {
      busy: () =>
        store.read().editable && autofill.run.read().status === "working",
      undoAt: () => stepAt("undo"),
      redoAt: () => stepAt("redo"),
      undo: () => follow("undo"),
      redo: () => follow("redo"),
      step: () => store.history().undo.at(-1),
      subscribe(listener) {
        const stops = [
          store.subscribe(listener),
          autofill.run.subscribe(listener),
        ];
        return () => stops.forEach((stop) => stop());
      },
    },
    ...also,
  ]);
  const timeline: Timeline = {
    ...steps,
    undo: () => says.press(steps.undo),
    redo: () => says.press(steps.redo),
  };
  const says = createSays(timeline, session);

  // ---- what left the grid
  const now = (): {
    readonly view: PuzzleView;
    readonly step: Step | undefined;
    readonly steps: number;
  } => {
    const { undo } = store.history();
    return { view: store.read().view, step: undo.at(-1), steps: undo.length };
  };
  let before = now();
  /** The grid before the last step, for as long as commands are joined to it. */
  let base = before.view;
  store.subscribe(() => {
    const was = before;
    const { view, step, steps } = (before = now());
    if (view === was.view) return;
    // Taken back, put back, or changed from elsewhere: no step of the maker's now.
    if (moving || step === undefined || step === was.step) return;
    const joined =
      step.join !== undefined &&
      step.join === was.step?.join &&
      steps === was.steps;
    if (!joined) base = was.view;
    const left = leftTheGrid(base, view);
    if (left.length === 0) return;
    says.news({
      text: Copy.studioWords.theme.leftGrid({
        answers: joinList(left),
        count: left.length,
      }),
      undo: true,
    });
  });

  // ---- a clue asking for an entry's name
  const ask = entryAsk(store);
  const naming = Copy.studioClues.naming;
  const asking: Source<Standing | null> = {
    read() {
      const by = ask.now.read()?.by;
      return by === undefined
        ? null
        : {
            text: naming.ask({ entry: nameOf(by) }),
            way: { label: naming.cancel, run: ask.end },
          };
    },
    subscribe: ask.now.subscribe,
  };
  says.now(asking);
  ask.named.subscribe(() => {
    const named = ask.named.read();
    if (named === null) return;
    says.news({
      text: naming.added({ entry: nameOf(named.entry) }),
      way: {
        label: naming.instead({ entry: nameOf(named.or) }),
        run: named.swap,
      },
    });
  });

  const studio: StudioStore = {
    read: store.read,
    subscribe: store.subscribe,
    session,
    press: says.press,
    refuse: says.refuse,
    undo: timeline.undo,
    redo: timeline.redo,
    run(command, options) {
      says.press(() => {
        const was = store.read();
        if (!was.editable)
          return says.refuse({ text: Copy.studio.actions.readOnly });
        store.run(command, options);
        // Whoever asked, a lock that kept it out is said.
        const refused = refusal(was, store.read(), command);
        if (refused === null) return;
        const { text, unlock } = refused;
        says.refuse({
          text,
          way: {
            label: Copy.studioControls.refused.unlock,
            run: () => studio.run({ type: "unlock", squares: unlock }),
          },
        });
      });
    },
  };

  return {
    studio,
    autofill,
    timeline,
    says,
    do: (action, context) =>
      says.press(() => {
        const can = action.enabled(context);
        if (can !== true) {
          says.refuse({ text: can });
          return false;
        }
        action.run(context);
        return true;
      }),
    open: autofill.open,
  };
}
