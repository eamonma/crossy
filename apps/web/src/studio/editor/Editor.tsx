// An open puzzle: the bar, the grid with its panels, and the commands that act on them.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Copy } from "@crossy/copy/studio";
import { CommandMenu } from "../../commands/CommandMenu";
import { useCommandMenu } from "../../commands/CommandMenuProvider";
import { createSource, useSource } from "../../grid/source";
import { isMacPlatform } from "../../shortcuts/chords";
import { studioHref } from "../../nav";
import type { Navigate } from "../../nav";
import type { Step } from "@crossy/studio";
import { usePreferences, useSession, useStudio } from "../contracts";
import type {
  ActionContext,
  FrameSlots,
  PuzzleOnline,
  LayoutControls,
  MenuRequest,
  PhoneTab,
  StudioServices,
  StudioStore,
} from "../contracts";
import type { StudioDevice } from "../device";
import { createLayoutStore } from "../layout/layoutStore";
import { useInShell, useMain } from "../inShell";
import { useNotices } from "../Notice";
import type { NoticeMessage } from "../Notice";
import { useAutofill } from "../autofill";
import { AutofillBoard, motionActions } from "../motion";
import { boardInput, entryAsk } from "../board";
import { BOOK, panelTitle } from "../panels";
import { AutofillOptions } from "../panels/AutofillOptions";
import { findingsOf } from "../panels/findings";
import { ProblemsAnnouncer } from "../panels/Problems";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { Banners } from "./Banners";
import { frameActions } from "../actions/frameActions";
import { fetchTheRest, laterDialog } from "../later";
import { gridActions } from "../actions/gridActions";
import { refusal } from "../actions/refusal";
import { actionForKey, createActionRegistry } from "../actions/registry";
import { createTimeline } from "../actions/timeline";
import { whereIs } from "../actions/where";
import { whereChanged } from "../actions/whereChanged";
import { entryName, words as controlWords } from "../actions/words";
import { AreaBar, CommandRows, GridMenu, Toolbar } from "../menu";
import { readClues, writeClue } from "../clues/view";
import { boardMarks } from "./boardMarks";
import { withVersions } from "../versions/WithVersions";
import { SLOTS } from "./slots";
import { firstStep, stepsLeft } from "./steps";
import { TopBar } from "./TopBar";
import { GRID, Workspace, focusGrid } from "./Workspace";
import { useTyping } from "./useTyping";

const SettingsDialog = laterDialog(() =>
  import("./SettingsDialog").then((file) => file.SettingsDialog),
);
const ShortcutsDialog = laterDialog(() =>
  import("./ShortcutsDialog").then((file) => file.ShortcutsDialog),
);
const LayoutsDialog = laterDialog(() =>
  import("./LayoutsDialog").then((file) => file.LayoutsDialog),
);

/** Too narrow for panels beside the grid, or a phone on its side: too low for them. */
const PHONE = "(max-width: 767px), (max-height: 500px) and (pointer: coarse)";
const watchPhone = (tell: () => void): (() => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
};
const isPhone = (): boolean => window.matchMedia(PHONE).matches;

/** Where typing starts in a panel. */
const FIELDS = '[contenteditable="true"], input:not([type="hidden"]), textarea';
const LISTED = '[data-panel="problems"]:not([hidden])';
/** The grid has the keyboard, or nothing does. */
const isGrid = (target: EventTarget | null): boolean =>
  target === document.body ||
  (target instanceof HTMLElement &&
    target.closest('[data-panel="grid"]') !== null);
/** A field with an Undo of its own, or a menu: keys there are not the Studio's. */
const isField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  target.closest('input, textarea, select, [contenteditable="true"]') !== null;

/** Review is one thing: in its step the clues open to be read through, and in the Clues step to be
 * written. Either can be had in the other. */
function showCluesFor(layout: string, studio: StudioStore): void {
  if (layout === "review") readClues(studio, "all");
  else if (layout === "clues") writeClue(studio);
}

/** What is said while a press in the grid names an entry for the clue being written, and once it has
 * named one that was not the only one it could have meant. */
function useAsking(
  studio: StudioStore,
  notify: (message: NoticeMessage) => void,
): NoticeMessage | null {
  const ask = entryAsk(studio);
  const by = useSource(ask.now, (asked) => asked?.by ?? null);
  const keys = useSource(ask.now, (asked) => asked?.keys === true);
  const named = useSource(ask.named);
  const words = Copy.studioClues.naming;
  useEffect(() => {
    if (named === null) return;
    notify({
      text: words.added({ entry: entryName(named.entry) }),
      action: {
        label: words.instead({ entry: entryName(named.or) }),
        run: named.swap,
      },
    });
  }, [named, notify, words]);
  return useMemo(() => {
    if (by === null) return null;
    const text = words.ask({ entry: entryName(by) });
    const typed = keys && !window.matchMedia("(pointer: coarse)").matches;
    return {
      text: typed ? `${text} ${words.keys}` : text,
      action: { label: words.cancel, run: ask.end },
    };
  }, [by, keys, ask, words]);
}

const NOWHERE: FrameSlots = {};
/** Autofill's board, or the version being looked at. */
const BoardOrVersion = withVersions(AutofillBoard);

export function Editor({
  puzzle,
  device,
  params,
  navigate,
  online,
  slots: places = online === undefined ? NOWHERE : SLOTS,
}: {
  puzzle: OpenedPuzzle;
  /** Publishing and versions. Absent where nothing can be sent. */
  online?: PuzzleOnline | undefined;
  device: StudioDevice;
  params: URLSearchParams;
  navigate: Navigate;
  slots?: FrameSlots;
}) {
  const { store } = puzzle;
  const { account } = useSyncExternalStore(
    puzzle.notice.subscribe,
    puzzle.notice.read,
  );
  // Versions are the account's. For a puzzle that is in none, the saved line is only a line.
  const slots = useMemo((): FrameSlots => {
    if (online === undefined || account !== null) return places;
    const others = { ...places };
    delete (others as { SavedList?: unknown }).SavedList;
    return others;
  }, [places, online, account === null]);
  useEffect(fetchTheRest, []);
  const phone = useSyncExternalStore(watchPhone, isPhone);
  const form = phone ? "phone" : "desktop";
  /** What the puzzle needs first, as it opens. */
  const [first] = useState(() => {
    const { document, view } = store.read();
    return firstStep(stepsLeft(document, view, findingsOf(document, view)));
  });
  // A phone has the letter keys in front, unless theme entries are waiting for a grid.
  const [phoneTab, setPhoneTab] = useState<PhoneTab>(
    first === "theme" ? "themeEntries" : "keyboard",
  );
  const Main = useMain();
  const inShell = useInShell();
  const main = useRef<HTMLDivElement>(null);
  const typing = useTyping(main, phone);
  const notices = useNotices();
  const { say: notify } = notices;
  const [dialog, setDialog] = useState<
    "layouts" | "settings" | "autofill" | "shortcuts" | null
  >(null);
  /** The menu on the grid. */
  const [asked, setAsked] = useState<MenuRequest | null>(null);
  /** The bar beside the area found a place for itself. */
  const [placed, setPlaced] = useState(true);
  /** Letters the command being pointed at would take out. */
  const [losing] = useState(() =>
    createSource<ReadonlySet<number>>(new Set<number>()),
  );
  const [said, setSaid] = useState("");
  const titleField = useRef<HTMLInputElement>(null);
  const menu = useCommandMenu();

  const [layouts] = useState(() =>
    createLayoutStore({
      puzzleId: store.read().id,
      first,
      panels: BOOK,
      storage: device.storage,
      now: device.now,
      newId: device.newId,
    }),
  );
  const layout = useSyncExternalStore(layouts.subscribe, layouts.read);

  // The saved line's list goes when anything else is asked for its place.
  const [savedList, setSavedList] = useState(false);
  useEffect(() => setSavedList(false), [layout.current, phoneTab]);
  useEffect(() => {
    if (layout.editing) setSavedList(false);
  }, [layout.editing]);
  const openSavedList = useCallback((): void => {
    if (layouts.read().editing) layouts.edit(false);
    layouts.maximize(null);
    setSavedList(true);
  }, [layouts]);

  /** Take a step back or forward, and the cursor to what it changed. */
  const followed = (step: Step | undefined, take: () => void): void => {
    take();
    if (step === undefined) return;
    const to = whereChanged(
      step.changes,
      store.read().view,
      store.session.read(),
    );
    if (to !== null) store.session.set(to);
  };
  const [timeline] = useState(() =>
    createTimeline([
      {
        undoAt: () =>
          store.read().editable
            ? (store.history().undo.at(-1)?.at ?? null)
            : null,
        redoAt: () =>
          store.read().editable
            ? (store.history().redo.at(-1)?.at ?? null)
            : null,
        undo: () => followed(store.history().undo.at(-1), store.undo),
        redo: () => followed(store.history().redo.at(-1), store.redo),
      },
      {
        undoAt: () => layouts.read().undoAt,
        redoAt: () => layouts.read().redoAt,
        undo: layouts.undo,
        redo: layouts.redo,
      },
    ]),
  );
  // Whoever asks the store to undo takes back the last thing that happened, layout included.
  const studio = useMemo<StudioStore>(
    () => ({
      read: store.read,
      subscribe: store.subscribe,
      run(command, options) {
        const before = store.read();
        store.run(command, options);
        if (!before.editable) return;
        // Whoever asked, a lock that kept it out is said.
        const refused = refusal(before, store.read(), command);
        if (refused === null) return;
        const { text, unlock } = refused;
        const label = controlWords.refused.unlock;
        const run = (): void => store.run({ type: "unlock", squares: unlock });
        notify({ text, action: { label, run } });
      },
      session: store.session,
      undo: timeline.undo,
      redo: timeline.redo,
    }),
    [store, timeline, notify],
  );
  const canUndo = useStudio(store, () => timeline.canUndo());
  const canRedo = useStudio(store, () => timeline.canRedo());

  const controls = useMemo<LayoutControls>(
    () => ({
      ...layouts,
      select(id) {
        // Pressed again, a step is as it opens: its list, its tab and its view of the clues.
        setSavedList(false);
        layouts.select(id);
        if (!isPhone()) showCluesFor(id, studio);
      },
      show(panel, focus) {
        setSavedList(false);
        if (isPhone()) setPhoneTab(panel);
        else layouts.show(panel);
        requestAnimationFrame(() => {
          const shown = document.querySelector<HTMLElement>(
            `[data-panel="${panel}"]`,
          );
          const field =
            focus === "field"
              ? shown?.querySelector<HTMLElement>(FIELDS)
              : undefined;
          (field ?? shown)?.focus({ preventScroll: true });
        });
      },
      reset() {
        if (!layouts.read().changed) return;
        layouts.reset();
        notify({ text: Copy.studio.said.reset, undo: timeline.undo });
      },
    }),
    [layouts, timeline, studio, notify],
  );
  useEffect(() => {
    // A phone has no steps.
    if (phone) return;
    let at: string | null = null;
    // At once, so whoever opens a step can go on to ask for something else in it.
    const follow = (): void => {
      const { current } = layouts.read();
      if (current !== at) showCluesFor(current, studio);
      at = current;
    };
    follow();
    return layouts.subscribe(follow);
  }, [phone, layouts, studio]);
  const autofill = useAutofill(store, device);
  const services = useMemo<StudioServices>(
    () => ({
      ...device.services,
      autofill,
      ...(online !== undefined && { online }),
    }),
    [device, autofill, online],
  );
  const context = useMemo<ActionContext>(
    () => ({ studio, services, layout: controls }),
    [studio, services, controls],
  );

  const goBack = useCallback(() => {
    navigate(studioHref(params));
  }, [navigate, params]);
  const latestBack = useRef(goBack);
  useEffect(() => {
    latestBack.current = goBack;
  }, [goBack]);
  const [registry] = useState(() => {
    const made = createActionRegistry();
    made.add(
      frameActions({
        timeline,
        layouts,
        roomy: () => !isPhone(),
        rename: () => {
          titleField.current?.focus();
          titleField.current?.select();
        },
        allPuzzles: () => latestBack.current(),
        settings: () => setDialog("settings"),
        autofillOptions: () => setDialog("autofill"),
        shortcuts: () => setDialog("shortcuts"),
      }),
    );
    made.add(motionActions());
    made.add(gridActions({ touch: isPhone }));
    return made;
  });
  const actions = useSyncExternalStore(registry.subscribe, registry.list);

  // ---- keys: any action's, from anywhere that is not a text field and did not take the key
  const mac = useMemo(() => isMacPlatform(navigator.userAgent), []);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || isField(e.target)) return;
      if (document.querySelector('[role="dialog"], [role="menu"]') !== null)
        return;
      // A plain key is for the grid. On a button or in a panel it has a meaning of its own there.
      const chord = e.metaKey || e.ctrlKey || e.altKey || /^F\d+$/.test(e.key);
      if (!chord && !isGrid(e.target)) return;
      const action = actionForKey(registry.list(), e, mac, context);
      if (action === undefined) return;
      e.preventDefault();
      const can = action.enabled(context);
      if (can === true) action.run(context);
      else notify({ text: can });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [registry, context, mac, notify]);

  // ---- leaving with something unsaved
  useEffect(() => {
    // A phone may end a hidden page without another word, so hidden counts as leaving.
    const hidden = (): void => {
      if (document.visibilityState === "hidden") puzzle.leaving();
    };
    // A save under way is written down as the page goes. Only one that failed is worth a warning.
    const warn = (e: BeforeUnloadEvent): void => {
      if (store.read().save.status === "failed") e.preventDefault();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", puzzle.leaving);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", puzzle.leaving);
      window.removeEventListener("beforeunload", warn);
    };
  }, [puzzle, store]);

  /** Publishing is where Review ends: this leads there, and what is at its foot does it. */
  const publish = (): void => {
    const { document, view } = store.read();
    if (!isPhone()) layouts.select("review");
    // Even in Review the list may be folded away or closed.
    controls.show("problems");
    const count = findingsOf(document, view).errors.length;
    if (count === 0) return;
    // Once the list is on the page. It says so itself, and is read out: the keyboard goes to it, which
    // only says its name. A window too narrow for the list says it here, and gives the list the room.
    requestAnimationFrame(() => {
      const { notReady, toDoFirst } = Copy.studioWords.problems;
      if (main.current?.querySelector(LISTED) !== null)
        setSaid(`${notReady}. ${toDoFirst({ count })}`);
      else
        notify({
          text: Copy.studio.editor.publishLeft,
          action: {
            label: Copy.studio.actions.showPanel({
              panel: panelTitle("problems"),
            }),
            run: () => layouts.maximize("problems"),
          },
        });
    });
  };
  // ---- the grid's menu, its marks, and the bar beside an area
  const [reviewing] = useState(() => createSource(false));
  useEffect(
    () =>
      reviewing.set(
        phone ? phoneTab === "problems" : layout.current === "review",
      ),
    [reviewing, phone, phoneTab, layout.current],
  );
  const boardProps = useMemo(
    () => ({
      onMenu: setAsked,
      marks: boardMarks(studio, autofill, {
        open: reviewing,
        ignored: services.ignored,
      }),
      onShowFill: () => controls.show("fill"),
      losing,
    }),
    [studio, autofill, services, reviewing, controls, losing],
  );
  const asking = useAsking(studio, notify);
  const giveGrid = useCallback(() => focusGrid(document), []);
  const openCommands = (from: HTMLElement | null): void =>
    menu.openMenu(from ?? document.querySelector<HTMLElement>(GRID));
  const hasArea = useSession(store.session, (s) => s.area !== null);
  const { showToolbar } = usePreferences(services.preferences);
  // A rebus is typed with the letter keys, which are a tab on a phone.
  const rebus = useSource(boardInput(studio).rebus) !== null;
  useEffect(() => {
    if (rebus) setPhoneTab("keyboard");
  }, [rebus]);

  const panelProps = useMemo(
    () => ({ studio, services, layout: controls }),
    [studio, services, controls],
  );
  const close = (): void => setDialog(null);
  const { ClashWays } = slots;
  return (
    <Main ref={main} className="st-editor" data-typing={typing || undefined}>
      <TopBar
        studio={studio}
        account={account}
        online={online}
        toolbar={showToolbar}
        layouts={{
          ...layouts,
          select: controls.select,
          reset: controls.reset,
        }}
        layout={layout}
        form={form}
        title={titleField}
        canUndo={canUndo || timeline.canUndo()}
        canRedo={canRedo || timeline.canRedo()}
        onUndo={timeline.undo}
        onRedo={timeline.redo}
        onBack={goBack}
        onLayouts={() => setDialog("layouts")}
        savedList={
          slots.SavedList === undefined
            ? null
            : {
                open: savedList,
                toggle: () =>
                  savedList ? setSavedList(false) : openSavedList(),
              }
        }
        onCommands={menu.openMenu}
        onPublish={publish}
        publishInReview={
          slots.ReviewFoot !== undefined && layout.current === "review"
        }
      />
      {!phone && !layout.editing && (showToolbar || (hasArea && !placed)) && (
        <Toolbar
          context={context}
          actions={actions}
          losing={losing}
          areaBar={placed}
          onMore={(from) => {
            const { square, area } = whereIs(context);
            const { left, bottom } = from.getBoundingClientRect();
            setAsked({
              squares: area ?? [square],
              x: left,
              y: bottom + 4,
              byKey: true,
            });
          }}
          onHide={() => {
            services.preferences.set({ showToolbar: false });
            giveGrid();
          }}
          onAll={openCommands}
        />
      )}
      <Banners
        puzzle={puzzle}
        clashWays={
          ClashWays &&
          ((settled) => (
            <ClashWays
              {...panelProps}
              form={form}
              openSavedList={openSavedList}
              onSettled={settled}
            />
          ))
        }
        onOpenCopy={(id) => navigate(studioHref(params, id))}
        onSaveToAccount={() =>
          void device.account?.saveToAccount(store.read().id).catch(() => {})
        }
      />
      <Workspace
        layouts={layouts}
        Board={BoardOrVersion}
        panelProps={panelProps}
        slots={slots}
        savedList={savedList}
        onSavedListClose={() => {
          setSavedList(false);
          document.querySelector<HTMLElement>(".st-saved")?.focus();
        }}
        registry={registry}
        form={form}
        phoneTab={phoneTab}
        onPhoneTab={setPhoneTab}
        typing={typing}
        say={setSaid}
        notices={notices}
        standing={asking}
        board={boardProps}
        over={(front) =>
          hasArea && (
            <AreaBar
              context={context}
              actions={actions}
              form={form}
              marks={boardProps.marks}
              losing={losing}
              quiet={asked !== null}
              front={front}
              onPlace={setPlaced}
            />
          )
        }
        onClosed={(panel) =>
          notify({
            text: Copy.studio.said.closed({ panel: panelTitle(panel) }),
            undo: timeline.undo,
          })
        }
      />
      <span className="sr-only" role="status">
        {said}
      </span>
      <ProblemsAnnouncer studio={studio} services={services} />
      <GridMenu
        request={asked}
        onClose={() => setAsked(null)}
        context={context}
        actions={actions}
        form={form}
        losing={losing}
        focusGrid={giveGrid}
        onAll={() => openCommands(null)}
      />
      <CommandRows context={context} actions={actions} open={menu.open} />
      {/* The app has one, and these commands are in it. */}
      {!inShell && <CommandMenu />}
      <SettingsDialog
        open={dialog === "settings"}
        onOpenChange={(open) => !open && close()}
        studio={studio}
      />
      <AutofillOptions
        {...{ studio, services }}
        open={dialog === "autofill"}
        onOpenChange={(open) => !open && close()}
      />
      <ShortcutsDialog
        open={dialog === "shortcuts"}
        onOpenChange={(open) => !open && close()}
        context={context}
        actions={actions}
      />
      <LayoutsDialog
        open={dialog === "layouts"}
        onOpenChange={(open) => !open && close()}
        layouts={layouts}
        state={layout}
        roomy={!phone}
      />
    </Main>
  );
}
