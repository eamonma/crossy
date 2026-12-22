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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CommandMenu } from "../../commands/CommandMenu";
import {
  useCommandMenu,
  useCommands,
} from "../../commands/CommandMenuProvider";
import { shortcutLabel } from "../../commands/hotkey";
import type { Command } from "../../commands/types";
import { isMacPlatform } from "../../shortcuts/chords";
import { studioHref } from "../../nav";
import type { Navigate } from "../../nav";
import { useSession, useStudio } from "../contracts";
import type {
  ActionContext,
  LayoutControls,
  PanelId,
  StudioServices,
  StudioStore,
} from "../contracts";
import type { StudioDevice } from "../device";
import { createLayoutStore } from "../layout/layoutStore";
import { Notice } from "../Notice";
import type { NoticeMessage } from "../Notice";
import { useAutofill } from "../autofill";
import { StudioBoard } from "../board";
import { BOOK, panelTitle } from "../panels";
import { ProblemsAnnouncer } from "../panels/Problems";
import type { OpenedPuzzle } from "../store/openPuzzle";
import { Banners } from "./Banners";
import { baseActions } from "./baseActions";
import { LayoutsDialog } from "./LayoutsDialog";
import {
  GROUP_ORDER,
  actionForKey,
  createActionRegistry,
  titleOf,
} from "./registry";
import { createTimeline } from "./timeline";
import { TopBar } from "./TopBar";
import { Workspace } from "./Workspace";
import type { PhoneTab } from "./PhoneTabs";

const PHONE = "(max-width: 767px)";
const watchPhone = (tell: () => void): (() => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
};
const isPhone = (): boolean => window.matchMedia(PHONE).matches;

/** A field with an Undo of its own, or a menu: keys there are not the Studio's. */
const isField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  target.closest('input, textarea, select, [contenteditable="true"]') !== null;

export function Editor({
  puzzle,
  device,
  params,
  navigate,
}: {
  puzzle: OpenedPuzzle;
  device: StudioDevice;
  params: URLSearchParams;
  navigate: Navigate;
}) {
  const { store } = puzzle;
  const phone = useSyncExternalStore(watchPhone, isPhone);
  const form = phone ? "phone" : "desktop";
  const [phoneTab, setPhoneTab] = useState<PhoneTab>("keyboard");
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [dialog, setDialog] = useState<"layouts" | "publish" | null>(null);
  const [said, setSaid] = useState("");
  const titleField = useRef<HTMLInputElement>(null);
  const menu = useCommandMenu();

  const [layouts] = useState(() =>
    createLayoutStore({
      puzzleId: store.read().id,
      panels: BOOK,
      storage: device.storage,
      now: device.now,
      newId: device.newId,
    }),
  );
  const layout = useSyncExternalStore(layouts.subscribe, layouts.read);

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
        undo: store.undo,
        redo: store.redo,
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
      run: store.run,
      session: store.session,
      undo: timeline.undo,
      redo: timeline.redo,
    }),
    [store, timeline],
  );
  const canUndo = useStudio(store, () => timeline.canUndo());
  const canRedo = useStudio(store, () => timeline.canRedo());

  const controls = useMemo<LayoutControls>(
    () => ({
      ...layouts,
      show(panel: PanelId) {
        if (isPhone()) return setPhoneTab(panel);
        layouts.show(panel);
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLElement>(`[data-panel="${panel}"]`)
            ?.focus({ preventScroll: true }),
        );
      },
      reset() {
        if (!layouts.read().changed) return;
        layouts.reset();
        setNotice({ text: Copy.studio.said.reset, undo: timeline.undo });
      },
    }),
    [layouts, timeline],
  );
  const autofill = useAutofill(store, device);
  const services = useMemo<StudioServices>(
    () => ({ ...device.services, autofill }),
    [device, autofill],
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
      baseActions({
        timeline,
        layouts,
        roomy: () => !isPhone(),
        rename: () => {
          titleField.current?.focus();
          titleField.current?.select();
        },
        allPuzzles: () => latestBack.current(),
      }),
    );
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
      const action = actionForKey(registry.list(), e, mac);
      if (action === undefined) return;
      e.preventDefault();
      if (action.enabled(context) === true) action.run(context);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [registry, context, mac]);

  // ---- the command menu lists the same actions
  const editable = useStudio(store, (s) => s.editable);
  const tool = useSession(store.session, (s) => s.tool);
  const commands = useMemo<Command[]>(() => {
    // What decides whether an action can run now. Named so the list is made again when it moves.
    void [canUndo, canRedo, editable, tool, layout, phone];
    const here = actions.filter((one) => one.applies?.(context) !== false);
    return here.map((action) => {
      const can = action.enabled(context);
      const key = action.keys?.[0];
      return {
        id: action.id,
        label: titleOf(action, context),
        group: {
          id: action.group,
          heading: Copy.studio.actions.group[action.group],
          rank: GROUP_ORDER.indexOf(action.group),
        },
        ...(action.keywords !== undefined && { keywords: action.keywords }),
        ...(key !== undefined && { shortcut: shortcutLabel(key, mac) }),
        ...(action.checked?.(context) === true && { checked: true }),
        ...(can !== true && { disabled: true, hint: can }),
        run: () => action.run(context),
      };
    });
  }, [actions, context, mac, canUndo, canRedo, editable, tool, layout, phone]);
  useCommands(commands);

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

  const publish = async (): Promise<void> => {
    const result = await services.publish.publish(store.read().document);
    if (result.status === "notAvailable") setDialog("publish");
  };
  const panelProps = useMemo(
    () => ({ studio, services, layout: controls }),
    [studio, services, controls],
  );
  const close = (): void => setDialog(null);
  return (
    <main className="st-editor">
      <TopBar
        studio={studio}
        layouts={{ ...layouts, reset: controls.reset }}
        layout={layout}
        form={form}
        title={titleField}
        canUndo={canUndo || timeline.canUndo()}
        canRedo={canRedo || timeline.canRedo()}
        onUndo={timeline.undo}
        onRedo={timeline.redo}
        onBack={goBack}
        onLayouts={() => setDialog("layouts")}
        onCommands={menu.openMenu}
        onPublish={() => void publish()}
      />
      <Banners
        puzzle={puzzle}
        onOpenCopy={(id) => navigate(studioHref(params, id))}
      />
      <Workspace
        layouts={layouts}
        Board={StudioBoard}
        panelProps={panelProps}
        registry={registry}
        form={form}
        phoneTab={phoneTab}
        onPhoneTab={setPhoneTab}
        say={setSaid}
        onClosed={(panel) =>
          setNotice({
            text: Copy.studio.said.closed({ panel: panelTitle(panel) }),
            undo: timeline.undo,
          })
        }
      />
      <span className="sr-only" role="status">
        {said}
      </span>
      <ProblemsAnnouncer studio={studio} services={services} />
      <Notice
        message={notice}
        onDone={useCallback(() => setNotice(null), [])}
      />
      <CommandMenu />
      <LayoutsDialog
        open={dialog === "layouts"}
        onOpenChange={(open) => !open && close()}
        layouts={layouts}
        state={layout}
        roomy={!phone}
      />
      <Dialog
        open={dialog === "publish"}
        onOpenChange={(open) => !open && close()}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{Copy.studio.editor.publishSoon.title}</DialogTitle>
            <DialogDescription>
              {Copy.studio.editor.publishSoon.body}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" size="lg" onClick={close}>
              {Copy.studio.editor.publishSoon.close}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
