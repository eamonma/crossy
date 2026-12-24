// The clue surfaces. On a desk: the band over the board with the chosen clue, and the two lists
// where the solve page's frame has them (solveLayout/SolveFrame.tsx), Across and Down, with the
// people at the foot of Down. A phone keeps its own bar: prev/next steps, and the label opens a
// bottom-sheet browser. Both active-clue bars remain after completion; Analysis joins the clue panel
// instead of replacing its entry point. Empty axes state themselves plainly.
import { useEffect, useLayoutEffect, useRef } from "react";
import { Copy } from "@crossy/copy/web";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  Cross2Icon,
  ListBulletIcon,
} from "@radix-ui/react-icons";
import type { Direction } from "@crossy/engine";
import type { Clue } from "../domain/types";
import type { CluePresence, SolverEntry } from "./roster";
import { ClueText } from "./ClueText";
import { clueRowLabel } from "./clueLines";
import { Divider, cx } from "./primitives";
import { identityColor } from "./identityRoster";
import { useTheme } from "./useTheme";
import { PanelTabs, type PanelTab } from "./PanelTabs";
import { keepInView } from "./keepInView";
import { useReducedMotion } from "./settings/useReducedMotion";
import { useFrameState } from "../solveLayout/SolveFrame";
import { Button } from "@/components/ui/button";
import { SkeletonText } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

/** Clues the active clue cross-references, keyed `${direction}-${number}` (LiveApp filters to
 * entries this puzzle actually has). A row in this set gets a quiet amber wash so "See 42-Down"
 * and its friends read at a glance, always weaker than the active row's own amber. */
export type ReferencedClues = ReadonlySet<string>;

/**
 * The tab wiring the clue surfaces gain once a room is completed. When absent (mid-solve), every
 * surface is byte-identical to today: no header, no tab, the clue lists exactly as they were. When
 * present, a [Clues | Analysis] header caps the panel and the active tab's body cross-fades in place
 * of the clue lists (the Clues body is unchanged; only the sibling Analysis panel is added). The
 * content is passed in as a node so this module stays free of the analysis data plumbing.
 */
export interface AnalysisTab {
  /** The active tab. */
  readonly value: PanelTab;
  readonly onChange: (tab: PanelTab) => void;
  /** The Analysis panel body (AnalysisPanel or its placeholder). */
  readonly content: React.ReactNode;
}

/**
 * The panel body switch, keyed so React remounts the incoming body and the cross-fade re-arms per
 * tab. `.panel-fade` fades ONLY this inner content (reduced motion snaps); the panel frame and the
 * board never move, so the frozen Clues view stays pixel-identical, it just fades. `idBase`
 * namespaces the aria tabpanel ids so aria-labelledby resolves per surface.
 */
function TabbedBody({
  tab,
  idBase,
  clues,
}: {
  tab: AnalysisTab;
  idBase: string;
  clues: React.ReactNode;
}) {
  const isAnalysis = tab.value === "analysis";
  return (
    <div
      key={tab.value}
      role="tabpanel"
      id={`${idBase}-panel-${tab.value}`}
      aria-labelledby={`${idBase}-tab-${tab.value}`}
      className="panel-fade flex min-h-0 flex-1 flex-col motion-reduce:animate-none"
    >
      {isAnalysis ? tab.content : clues}
    </div>
  );
}

/** The clue containing the cursor on a given axis, if any. */
export function clueOn(
  clues: readonly Clue[],
  direction: Direction,
  cell: number,
): Clue | undefined {
  return clues.find((c) => c.direction === direction && c.cells.includes(cell));
}

/** The type steps the band's clue takes, largest first: one line, then two, then three. */
const BAND_STEPS = ["lead", "body", "ui"] as const;

/** Set the clue in the largest step the band holds; past the last, the clue is cut and the whole of
 * it is the title. Direct DOM writes, measured before paint. */
export function fitBand(el: HTMLElement): void {
  el.removeAttribute("title");
  for (const step of BAND_STEPS) {
    el.dataset.size = step;
    if (el.scrollHeight <= el.clientHeight + 1) return;
  }
  el.title = el.textContent ?? "";
}

/** Desktop only: the chosen clue, as wide as the board under it. Navigation lives in the lists and
 * the keyboard, so the band carries no controls. Its height is the frame's, whatever the clue: a
 * long one steps down the type scale and never moves the board. */
export function ClueStrip({
  clue,
  hidden = false,
  loading = false,
}: {
  clue: Clue | undefined;
  /** Hidden on desktop while the check vote takes the band (it replaces this chrome, then returns
   * it on close). The mobile clue bar is untouched. */
  hidden?: boolean;
  /** The room's loading skeleton. */
  loading?: boolean;
}) {
  const prose = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = prose.current;
    if (!el) return;
    const fit = () => fitBand(el);
    fit();
    // A new width (the window, a line dragged) or the face arriving re-fits the clue.
    const resize = new ResizeObserver(fit);
    if (el.parentElement) resize.observe(el.parentElement);
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) fit();
    });
    return () => {
      live = false;
      resize.disconnect();
    };
  }, [clue]);
  return (
    <div
      data-part="clue-band"
      className={`${hidden ? "md:hidden" : "md:flex"} hidden min-h-0 flex-1 items-center`}
    >
      <div className="flex w-full items-baseline">
        {loading ? (
          <div className="min-w-0 flex-1 text-lead/7">
            <SkeletonText bar="w-2/3" />
          </div>
        ) : clue ? (
          <>
            <span className="w-[5ch] shrink-0 text-ui font-semibold text-text-muted tabular-nums">
              {Copy.solve.clueTag({
                number: clue.number,
                direction: clue.direction,
              })}
            </span>
            <span ref={prose} className="band-prose font-medium text-text">
              <ClueText clue={clue} />
            </span>
          </>
        ) : (
          <span className="text-body text-text-subtle">
            {Copy.solve.noWord}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Mobile only: the active-clue bar. Prev/next step through clues on the current axis; the
 * label opens the sheet. On a mini with no word on an axis it states that plainly.
 *
 * Completion does not replace this bar: clue navigation stays live on a frozen board (DESIGN.md
 * section 5), and Analysis is available beside Clues in the sheet's completed-state tabs.
 */
export function ClueBar({
  clue,
  completed,
  loading = false,
  onOpen,
  onPrev,
  onNext,
}: {
  clue: Clue | undefined;
  completed?: boolean | undefined;
  /** The room's loading skeleton: the bar's own controls, inert, with bars in the clue's line
   * boxes, so the band it draws is the live bar's to the pixel. */
  loading?: boolean;
  onOpen: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div
      data-part="clue-band"
      className="md:hidden flex items-stretch border-b border-dashed border-border-dashed"
    >
      <Button
        variant="ghost"
        size="icon-lg"
        onClick={onPrev}
        disabled={loading}
        aria-label={Copy.solve.previousClue}
        className="self-center"
      >
        <ChevronLeftIcon />
      </Button>
      <button
        type="button"
        onClick={onOpen}
        disabled={loading}
        className="hit-target-y hit-target-low flex-1 min-w-0 flex items-center gap-2.5 px-1 py-2 text-left"
        aria-label={
          completed ? Copy.completion.showPanel : Copy.solve.clueList.show
        }
      >
        {loading ? (
          <>
            <div className="shrink-0 text-ui">
              <SkeletonText bar="w-6" />
            </div>
            <div className="min-w-0 flex-1 text-body">
              <SkeletonText bar="w-2/3" />
            </div>
          </>
        ) : clue ? (
          <>
            <span className="shrink-0 text-ui font-semibold text-text-muted tabular-nums">
              {Copy.solve.clueTag({
                number: clue.number,
                direction: clue.direction,
              })}
            </span>
            <span className="min-w-0 truncate text-body font-medium text-text">
              <ClueText clue={clue} />
            </span>
          </>
        ) : (
          <span className="text-body text-text-subtle">
            {Copy.solve.noWord}
          </span>
        )}
        <ListBulletIcon className="ml-auto shrink-0 text-text-subtle" />
      </button>
      <Button
        variant="ghost"
        size="icon-lg"
        onClick={onNext}
        disabled={loading}
        aria-label={Copy.solve.nextClue}
        className="self-center"
      >
        <ChevronRightIcon />
      </Button>
    </div>
  );
}

/** The responsive active-clue chrome. It is deliberately status-stable: completing a room freezes
 * mutations, not clue navigation, so neither the desktop strip nor mobile bar is unmounted. */
export function ActiveClueHeader({
  clue,
  completed,
  hideStripOnDesktop = false,
  onOpen,
  onPrev,
  onNext,
}: {
  clue: Clue | undefined;
  completed: boolean;
  /** Hide the desktop clue strip while the vote Proscenium occupies its band. */
  hideStripOnDesktop?: boolean;
  onOpen: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <>
      <ClueStrip clue={clue} hidden={hideStripOnDesktop} />
      <ClueBar
        clue={clue}
        completed={completed}
        onOpen={onOpen}
        onPrev={onPrev}
        onNext={onNext}
      />
    </>
  );
}

/** Past this many teammates on one clue the row shows a +N instead of more dots. Matches the
 * solving-now block's grouped-cluster cap so the two presence surfaces count crowds alike. */
const PRESENCE_CAP = 2;

/** Teammate presence at a clue row's right edge: one small colored dot per person on the clue,
 * capped with a +N, the same overlap-and-count vocabulary the solving-now block uses for a
 * crowded clue, shrunk to a marker. No initial (color alone reads at this size; the block above
 * owns names) and no self (your position is the amber row). It is absolutely positioned so it
 * rides the prose column's right padding without narrowing it: the clue text still wraps as it
 * did and the whole row stays the click target. Rendered at full strength even on a dimmed
 * (solved) row, since "someone is here" outranks the crossed-off treatment. */
function PresenceDots({ people }: { people: readonly SolverEntry[] }) {
  const isDark = useTheme().theme === "dark";
  const shown = people.slice(0, PRESENCE_CAP);
  const extra = people.length - shown.length;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 flex items-center"
    >
      <span className="flex -space-x-1">
        {shown.map((s) => (
          <span
            key={s.userId}
            className="h-[7px] w-[7px] rounded-full ring-1 ring-panel"
            style={{ background: identityColor(s.color, isDark) }}
          />
        ))}
      </span>
      {extra > 0 && (
        <span className="ml-0.5 text-caption font-semibold leading-none text-text-subtle tabular-nums">
          {Copy.room.overflow({ count: extra })}
        </span>
      )}
    </span>
  );
}

/** One clue: a right-aligned number gutter, then the prose. The active row is amber-5 on your
 * axis and amber-3 on the crossing one, the same language as the board's active word and
 * cross-reference tints. A clue the active clue references gets a quiet amber-3/40 wash, a step
 * below the crossing row's solid amber-3, so it reads as "look here" without competing with the
 * selection. A solved row (every cell filled) sits back like a crossed-off newsprint entry and
 * recovers on hover; the active and crossing rows never dim. Teammate presence dots ride the row's
 * right edge (see PresenceDots) and outlast the dimming. */
function ClueRow({
  clue: c,
  active,
  isCurrentAxis,
  filled,
  presence,
  referenced,
  buttonRef,
  onJump,
}: {
  clue: Clue;
  active: boolean;
  isCurrentAxis: boolean;
  filled?: ReadonlySet<number> | undefined;
  presence?: CluePresence | undefined;
  referenced?: ReferencedClues | undefined;
  buttonRef: React.Ref<HTMLButtonElement>;
  onJump: (clue: Clue) => void;
}) {
  const isRef =
    !active && referenced?.has(`${c.direction}-${c.number}`) === true;
  const solved =
    !active &&
    filled !== undefined &&
    c.cells.every((cell) => filled.has(cell));
  const onClue = presence?.get(`${c.direction}-${c.number}`);
  // The dimming lives on the content spans, not the whole button, so presence dots
  // keep full strength on a solved row (a child can never exceed its parent's opacity).
  const dim = solved && "opacity-40 group-hover:opacity-100";
  return (
    <button
      ref={active ? buttonRef : undefined}
      type="button"
      onClick={() => onJump(c)}
      aria-label={clueRowLabel(c, isRef)}
      className={cx(
        "group relative grid grid-cols-[3.2ch_1fr] w-full text-left cursor-pointer",
        active
          ? isCurrentAxis
            ? "bg-amber-5"
            : "bg-amber-3"
          : isRef
            ? "bg-amber-3/40 hover:bg-amber-3"
            : "hover:bg-amber-3",
      )}
    >
      <span
        className={cx(
          "py-1 pr-1.5 text-right text-ui font-semibold tabular-nums",
          active ? "text-text" : "text-text-muted",
          dim,
        )}
      >
        {c.number}
      </span>
      <span className={cx("py-1 pl-2 pr-4 text-ui text-text", dim)}>
        <ClueText clue={c} />
      </span>
      {onClue !== undefined && <PresenceDots people={onClue} />}
    </button>
  );
}

/** One direction's list in a phone's sheet. */
function ClueList({
  title,
  clues,
  activeNumber,
  isCurrentAxis,
  filled,
  presence,
  referenced,
  onJump,
}: {
  title: string;
  clues: readonly Clue[];
  activeNumber: number | null;
  isCurrentAxis: boolean;
  filled?: ReadonlySet<number> | undefined;
  presence?: CluePresence | undefined;
  referenced?: ReferencedClues | undefined;
  onJump: (clue: Clue) => void;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeNumber, isCurrentAxis]);

  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="px-4 py-1 text-center">
        <span className="text-caption font-semibold uppercase tracking-[var(--tracking-caps)] text-text">
          {title}
        </span>
      </div>
      <Divider />
      <ul className="list-none m-0 p-0 overflow-y-auto flex-1">
        {clues.length === 0 && (
          <li className="px-4 py-2 text-ui text-text-subtle">
            {Copy.solve.clueList.empty}
          </li>
        )}
        {clues.map((c) => (
          <li key={`${c.direction}-${c.number}`}>
            <ClueRow
              clue={c}
              active={c.number === activeNumber}
              isCurrentAxis={isCurrentAxis}
              filled={filled}
              presence={presence}
              referenced={referenced}
              buttonRef={activeRef}
              onJump={onJump}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What the lists on a desk say about the clues. */
export interface ClueListProps {
  readonly across: readonly Clue[];
  readonly down: readonly Clue[];
  readonly activeAcross: number | null;
  readonly activeDown: number | null;
  readonly currentDirection: Direction;
  readonly filled?: ReadonlySet<number> | undefined;
  readonly presence?: CluePresence | undefined;
  readonly referenced?: ReferencedClues | undefined;
  readonly onJump: (clue: Clue) => void;
}

/** The two lists on a desk or a tablet, each where the frame has it (SolveFrame.tsx), with the people
 * at the foot of Down. A phone draws neither: its clues are the bar and the sheet. */
export function ClueColumns({
  solvingNow,
  analysisTab,
  ...lists
}: ClueListProps & {
  solvingNow?: React.ReactNode;
  /** Present only once the room is completed and the endgame does not take its body: the
   * [Clues | Analysis] header stands on the story's side of the board. */
  analysisTab?: AnalysisTab | undefined;
}) {
  const frame = useFrameState();
  if (frame === null) return null;
  const { solved, hidden } = frame;
  const analysis = analysisTab?.value === "analysis";
  const onStorySide = (direction: Direction): boolean =>
    solved.place !== "sides" || direction === "down";
  const list = (direction: Direction) =>
    analysis && onStorySide(direction) ? null : (
      <ClueColumn
        {...lists}
        direction={direction}
        columns={solved[direction].columns}
        under={analysisTab !== undefined && onStorySide(direction)}
        foot={
          direction === "down" && solved.people && !analysis ? solvingNow : null
        }
      />
    );
  return (
    <>
      {analysisTab !== undefined && (
        <div
          data-place="story"
          className={cx(
            "flex flex-col",
            !analysis && "z-[1] pointer-events-none *:pointer-events-auto",
          )}
        >
          <PanelTabs
            value={analysisTab.value}
            onChange={analysisTab.onChange}
            variant="rail"
            idBase="rail"
          />
          {analysis && (
            <TabbedBody tab={analysisTab} idBase="rail" clues={null} />
          )}
        </div>
      )}
      {!hidden && list("across")}
      {!hidden && list("down")}
    </>
  );
}

function ClueColumn({
  direction,
  columns,
  under,
  foot,
  ...lists
}: ClueListProps & {
  direction: Direction;
  /** Newspaper columns inside the list. */
  columns: number;
  /** The completed room's tabs stand over the top of this list. */
  under: boolean;
  foot: React.ReactNode;
}) {
  const { filled, presence, referenced, onJump } = lists;
  const clues = lists[direction];
  const active = direction === "across" ? lists.activeAcross : lists.activeDown;
  const title = Copy.solve.direction.name({ direction });
  const scroller = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLButtonElement>(null);
  const settled = useRef(false);
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const box = scroller.current;
    if (box === null) return;
    const follow = (smooth: boolean): void => {
      const el = row.current;
      if (el === null || box.clientHeight === 0) return;
      const top =
        el.getBoundingClientRect().top -
        box.getBoundingClientRect().top +
        box.scrollTop;
      box.scrollTo({
        top: keepInView({
          top,
          height: el.offsetHeight,
          view: box.clientHeight,
          scroll: box.scrollTop,
        }),
        behavior: smooth ? "smooth" : "instant",
      });
    };
    follow(settled.current && !reduced);
    settled.current = true;
    // A list that changes size (the window, a line dragged, someone at its foot) keeps the clue.
    const resize = new ResizeObserver(() => follow(false));
    resize.observe(box);
    return () => resize.disconnect();
  }, [active, columns, reduced]);
  return (
    <section
      className={cx("clue-column", under && "pt-9")}
      data-part="clues"
      data-place={direction}
      aria-label={title}
    >
      <h2
        className={cx(
          "flex-none border-b border-dashed border-border-dashed py-2 pl-[calc(3.2ch+0.75rem)] text-caption font-semibold uppercase tracking-[var(--tracking-caps)]",
          lists.currentDirection === direction
            ? "text-text"
            : "text-text-muted",
        )}
      >
        {title}
      </h2>
      <div ref={scroller} className="clue-scroll">
        {clues.length === 0 ? (
          <p className="px-4 py-2 text-ui text-text-subtle">
            {Copy.solve.clueList.empty}
          </p>
        ) : (
          <ul style={columns > 1 ? { columnCount: columns } : undefined}>
            {clues.map((c) => (
              <li key={c.number}>
                <ClueRow
                  clue={c}
                  active={c.number === active}
                  isCurrentAxis={lists.currentDirection === direction}
                  filled={filled}
                  presence={presence}
                  referenced={referenced}
                  buttonRef={row}
                  onJump={onJump}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
      {foot !== null && foot !== undefined && (
        <div className="clue-people border-t border-dashed border-border-dashed empty:hidden">
          {foot}
        </div>
      )}
    </section>
  );
}

/** The lists while the room loads, where the real ones will stand. */
export function ClueColumnsLoading() {
  const frame = useFrameState();
  if (frame === null || frame.hidden) return null;
  return (["across", "down"] as const).map((direction) => (
    <div
      key={direction}
      className="clue-column"
      data-part="clues"
      data-place={direction}
    >
      <div className="flex-none border-b border-dashed border-border-dashed py-2 pl-[calc(3.2ch+0.75rem)] text-caption">
        <SkeletonText bar="w-16" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden py-3 pl-[calc(3.2ch+0.5rem)] pr-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <SkeletonText
            key={i}
            className="text-ui"
            bar={i % 3 === 1 ? "w-1/2" : "w-4/5"}
          />
        ))}
      </div>
    </div>
  ));
}

/** Mobile bottom sheet: both lists, a drag-handle header, dismissed by the scrim or the close. Once
 * a room is completed it carries the same [Clues | Analysis] segmented control at its head and the
 * Analysis panel, the iOS-style sheet the mock shows; mid-solve it is byte-identical to today. */
export function ClueSheet({
  open,
  onClose,
  across,
  down,
  activeAcross,
  activeDown,
  currentDirection,
  filled,
  presence,
  referenced,
  analysisTab,
  onJump,
}: {
  open: boolean;
  onClose: () => void;
  across: readonly Clue[];
  down: readonly Clue[];
  activeAcross: number | null;
  activeDown: number | null;
  currentDirection: Direction;
  filled?: ReadonlySet<number> | undefined;
  presence?: CluePresence | undefined;
  referenced?: ReferencedClues | undefined;
  /** Present only once the room is completed; absent leaves the sheet byte-identical to today. */
  analysisTab?: AnalysisTab | undefined;
  onJump: (clue: Clue) => void;
}) {
  const jumpAndClose = (clue: Clue): void => {
    onJump(clue);
    onClose();
  };

  // The frozen two-list Clues body, unchanged.
  const cluesBody = (
    <div className="grid grid-rows-2 min-h-0 flex-1">
      <div className="flex min-h-0 border-b border-dashed border-border-dashed">
        <ClueList
          title={Copy.solve.direction.name({ direction: "across" })}
          clues={across}
          activeNumber={activeAcross}
          isCurrentAxis={currentDirection === "across"}
          filled={filled}
          presence={presence}
          referenced={referenced}
          onJump={jumpAndClose}
        />
      </div>
      <div className="flex min-h-0">
        <ClueList
          title={Copy.solve.direction.name({ direction: "down" })}
          clues={down}
          activeNumber={activeDown}
          isCurrentAxis={currentDirection === "down"}
          filled={filled}
          presence={presence}
          referenced={referenced}
          onJump={jumpAndClose}
        />
      </div>
    </div>
  );

  // The panel is md:hidden, but shadcn's overlay renders through a portal and cannot inherit
  // that class; close on a live resize past the desktop breakpoint so a stray scrim never
  // outlives the mobile-only trigger that opened it (the old bespoke sheet hid both as one).
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia("(min-width: 48rem)");
    if (mq.matches) {
      onClose();
      return;
    }
    const onChange = (e: MediaQueryListEvent): void => {
      if (e.matches) onClose();
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [open, onClose]);

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="md:hidden gap-0 p-0 rounded-t-2xl data-[side=bottom]:h-[75dvh]"
      >
        {analysisTab !== undefined ? (
          // Completed: the grabber, the segmented control at the head, then the faded body. The
          // title collapses into the SheetTitle for a11y (screen readers still announce the sheet)
          // while the segmented control is the visible header the mock shows.
          <>
            <SheetHeader className="relative gap-0 p-0 px-3 pt-3 pb-1">
              <span className="absolute left-1/2 -translate-x-1/2 top-1.5 h-1 w-9 rounded-full bg-border" />
              <SheetTitle className="sr-only">
                {Copy.completion.panelTitle}
              </SheetTitle>
              <div className="mt-2 flex items-center gap-2">
                <PanelTabs
                  value={analysisTab.value}
                  onChange={analysisTab.onChange}
                  variant="segment"
                  idBase="sheet"
                  className="flex-1"
                />
                <SheetClose asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={Copy.shell.close}
                  >
                    <Cross2Icon />
                  </Button>
                </SheetClose>
              </div>
            </SheetHeader>
            <TabbedBody tab={analysisTab} idBase="sheet" clues={cluesBody} />
          </>
        ) : (
          <>
            <SheetHeader className="relative flex-row items-center justify-between gap-0 p-0 pl-4 pr-2 pt-3 pb-1">
              <span className="absolute left-1/2 -translate-x-1/2 top-1.5 h-1 w-9 rounded-full bg-border" />
              <SheetTitle>{Copy.solve.clueList.title}</SheetTitle>
              <SheetClose asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={Copy.shell.close}
                >
                  <Cross2Icon />
                </Button>
              </SheetClose>
            </SheetHeader>
            {cluesBody}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
