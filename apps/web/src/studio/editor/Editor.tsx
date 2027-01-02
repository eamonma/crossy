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
import { useCommandMenu } from "../../commands/CommandMenuProvider";
import { createSource, useSource } from "../../grid/source";
import { isMacPlatform } from "../../shortcuts/chords";
import { studioHref } from "../../nav";
import type { Navigate } from "../../nav";
import { usePreferences, useSession, useStudio } from "../contracts";
import type {
  ActionContext,
  FrameSlots,
  PuzzleOnline,
  LayoutControls,
  MenuRequest,
  StudioAction,
  PhoneTab,
  StudioServices,
  StudioStore,
} from "../contracts";
import type { StudioDevice } from "../device";
import { createLayoutStore } from "../layout/layoutStore";
import { useDesk } from "../desk/useDesk";
import { AutofillBoard, motionActions } from "../motion";
import { actionForKey } from "../actions/keys";
import {
  boardInput,
  boardMarks,
  createActionRegistry,
  findingsOf,
  firstStep,
  readClues,
  stepsLeft,
  whereIs,
  writeClue,
  isOfLook,
} from "@crossy/studio-desk";
import { LOOK_KEY } from "../layout/presets";
import { BOOK, panelTitle } from "../panels";
import { AutofillOptions } from "../panels/AutofillOptions";
import { ProblemsAnnouncer } from "../panels/Problems";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { Banners } from "./Banners";
import { gridActions } from "../actions/gridActions";
import { frameActions } from "../actions/frameActions";
import { fetchTheRest, laterDialog } from "../later";
import { AreaBar, CommandRows, GridMenu, Toolbar } from "../menu";
import { withVersions } from "../versions/WithVersions";
import { SLOTS } from "./slots";
import { TopBar } from "./TopBar";
import { GRID, TABS, Workspace, focusGrid } from "./Workspace";
import { PhoneTabs } from "./PhoneTabs";
import { useTyping } from "./useTyping";

const SettingsDialog = laterDialog(() =>
  import("./SettingsDialog").then((file) => file.SettingsDialog),
);
const ShortcutsDialog = laterDialog(() =>
  import("./ShortcutsDialog").then((file) => file.ShortcutsDialog),
);
const ExportDialog = laterDialog(() =>
  import("../files/ExportDialog").then((file) => file.ExportDialog),
);
const LayoutsDialog = laterDialog(() =>
  import("./LayoutsDialog").then((file) => file.LayoutsDialog),
);

const never = (): (() => void) => () => {};

/** Too narrow for panels beside the grid, or a phone on its side: too low for them. */
const PHONE = "(max-width: 767px), (max-height: 500px) and (pointer: coarse)";
const watchPhone = (tell: () => void): (() => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
};
const isPhone = (): boolean => window.matchMedia(PHONE).matches;

/** What can be done from the Look step, where the grid these act on is out of sight. Its own keys are its own
 * (look/LookStep.tsx). */
const isForLook = ({ id, target, group }: StudioAction): boolean =>
  target === "layout" || group === "puzzle" || id.startsWith("history.");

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
    return firstStep(
      stepsLeft(document, view, findingsOf(document, view)),
      view.numbers,
    );
  });
  // A phone has the letter keys in front, unless the puzzle begins with its theme entries.
  const [phoneTab, setPhoneTab] = useState<PhoneTab>(
    first === "theme" ? "themeEntries" : "keyboard",
  );
  const main = useRef<HTMLDivElement>(null);
  const typing = useTyping(main, phone);
  const [dialog, setDialog] = useState<
    "layouts" | "settings" | "autofill" | "shortcuts" | "export" | null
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
  // The Look step is for a maker whose puzzles can be published, since it is published that a look is seen.
  const session = device.online?.session;
  const mayDress = useSyncExternalStore(
    session?.subscribe ?? never,
    () => session?.read().mayStart === true,
  );
  const { LookStep } = slots;
  const hasLook = LookStep !== undefined && mayDress;
  const [looking, setLooking] = useState<{
    readonly board?: string | undefined;
  } | null>(null);
  const openLook = useCallback(
    (board?: string): void => {
      setSavedList(false);
      if (layouts.read().editing) layouts.edit(false);
      setLooking({ board });
    },
    [layouts],
  );
  useEffect(() => {
    if (layout.editing) setLooking(null);
  }, [layout.editing]);
  const inLook = hasLook && looking !== null;
  const latestLook = useRef({ has: hasLook, open: inLook });
  latestLook.current = { has: hasLook, open: inLook };
  const openSavedList = useCallback((): void => {
    if (layouts.read().editing) layouts.edit(false);
    layouts.maximize(null);
    setSavedList(true);
  }, [layouts]);

  const desk = useDesk(
    store,
    device,
    // One Undo for the puzzle and the layout.
    [
      {
        undoAt: () => layouts.read().undoAt,
        redoAt: () => layouts.read().redoAt,
        undo: layouts.undo,
        redo: layouts.redo,
        step: () => layouts.read().layout,
        subscribe: layouts.subscribe,
      },
    ],
  );
  const { studio, timeline, says, autofill } = desk;
  const canUndo = useStudio(store, () => timeline.canUndo());
  const canRedo = useStudio(store, () => timeline.canRedo());

  const controls = useMemo<LayoutControls>(
    () => ({
      ...layouts,
      select(id) {
        // Pressed again, a step is as it opens: its list, its tab and its view of the clues.
        setSavedList(false);
        setLooking(null);
        layouts.select(id);
        if (!isPhone()) showCluesFor(id, studio);
      },
      show(panel, focus) {
        setSavedList(false);
        setLooking(null);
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
        says.news({ text: Copy.studio.said.reset, undo: true });
      },
      openExport: () => setDialog("export"),
      openSettings: () => setDialog("settings"),
      ...(hasLook && { openLook }),
    }),
    [layouts, studio, says, hasLook, openLook],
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
    const made = createActionRegistry<StudioAction>();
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
        exporting: () => setDialog("export"),
        autofillOptions: () => setDialog("autofill"),
        shortcuts: () => setDialog("shortcuts"),
      }),
    );
    made.add([
      {
        id: "layout.use.look",
        title: Copy.studioLook.show,
        group: "layout",
        target: "layout",
        keys: [LOOK_KEY],
        applies: () => latestLook.current.has,
        enabled: () => true,
        checked: () => latestLook.current.open,
        run: ({ layout }) => layout.openLook?.(),
      },
    ]);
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
      if (latestLook.current.open && !isForLook(action)) return;
      e.preventDefault();
      desk.do(action, context);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [registry, context, mac, desk]);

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
        says.news({
          text: Copy.studio.editor.publishLeft,
          way: {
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

  const findings = useStudio(studio, (s) => findingsOf(s.document, s.view));
  const isDressed = useStudio(studio, (s) => s.document.look !== undefined);
  const lookLeft = {
    left: isDressed ? findings.errors.filter(isOfLook).length : null,
  };

  const panelProps = useMemo(
    () => ({ studio, services, layout: controls }),
    [studio, services, controls],
  );
  const close = (): void => setDialog(null);
  const { ClashWays } = slots;
  return (
    <div ref={main} className="st-editor" data-typing={typing || undefined}>
      <TopBar
        studio={studio}
        account={account}
        online={online}
        // In the Look step a click on the grid does what is picked there.
        toolbar={showToolbar || inLook}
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
          slots.ReviewFoot !== undefined &&
          layout.current === "review" &&
          !inLook
        }
        look={
          hasLook
            ? { ...lookLeft, open: inLook, onOpen: () => openLook() }
            : undefined
        }
      />
      {!phone &&
        !inLook &&
        !layout.editing &&
        (showToolbar || (hasArea && !placed)) && (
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
        online={online}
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
        look={hasLook ? { open: false, onOpen: () => openLook() } : undefined}
        cover={
          inLook && (
            <div className="st-panel st-look">
              <LookStep
                studio={studio}
                newId={device.newId}
                say={setSaid}
                board={looking.board}
                {...(phone && {
                  tabs: (
                    <PhoneTabs
                      tabs={TABS}
                      current={phoneTab}
                      look={{ open: true, onOpen: () => openLook() }}
                      onSelect={(tab) => {
                        setLooking(null);
                        setPhoneTab(tab);
                      }}
                    />
                  ),
                })}
              />
            </div>
          )
        }
        typing={typing}
        say={setSaid}
        says={says}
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
          says.news({
            text: Copy.studio.said.closed({ panel: panelTitle(panel) }),
            undo: true,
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
      <CommandRows
        context={context}
        actions={inLook ? actions.filter(isForLook) : actions}
        open={menu.open}
      />
      <SettingsDialog
        open={dialog === "settings"}
        onOpenChange={(open) => !open && close()}
        studio={studio}
      />
      <ExportDialog
        open={dialog === "export"}
        onOpenChange={(open) => !open && close()}
        puzzle={studio.read}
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
    </div>
  );
}
