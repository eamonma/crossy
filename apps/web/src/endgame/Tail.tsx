// What follows Finished board in the log, on the same page and under the same finger (ENDGAME.md 5.10): what
// everyone was like, then the next puzzle. Nothing here stands over the log, so the log never steps away for
// it. Off the finished board it waits under the last row, seen and not pressed: a press there goes to the
// finish first.
//
//   useLogScroll   the log's own page (useLogScroll.ts)
//   useTailList    the picks' own list, which has no player (EndgameList.tsx)
//   useHeldRows    either of them, as a press changes what stands on it
import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import type { ReactNode, RefObject } from "react";
import type { ColumnGeometry } from "./columnGeometry";
import { AIR, heldBy, restLine } from "./logScroll";
import { Personalities } from "./personalities/Personalities";
import { usePersonalities } from "./personalities/usePersonalities";
import type { PersonalitiesView } from "./personalities/usePersonalities";
import { useReducedMotion } from "../ui/settings/useReducedMotion";

/** What follows, or nothing: then the log ends where it always did. `foot` is how much of the page the bar
 * stands on. */
export const Tail = forwardRef<
  HTMLDivElement,
  { next: ReactNode; away?: boolean; foot?: number; onPress?: () => void }
>(function Tail({ next, away = false, foot = 0, onPress }, ref) {
  const own = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => own.current!);
  const view = useHeldRows(own, usePersonalities(), foot, onPress);
  return (
    <div ref={own} className="ec-tail" inert={away}>
      {view !== null && <Personalities view={view} />}
      {next}
    </div>
  );
});

/** What a press leaves standing, and where. */
interface Stood {
  readonly el: HTMLElement;
  readonly top: number;
}

/** How long what a press moves takes to come to its place, in ms. */
const MOVE_MS = 260;

/** How far down the page the first of everyone's rows is left. The page's top edge fades over 56 px
 * (endgame.css), and a row's words begin about 14 px into it, so they read. Any further down and the page
 * has too little over it to give back when the reader's line closes. */
const UNDER_FADE = 24;

/**
 * A press opens one person's line and closes another's, or brings everyone in. The rows change size round
 * whoever was pressed, and theirs stays under the finger: the page is scrolled by what changed over it, and
 * up by what of their line is under the bar. Everything then comes to its new place from its old one, by
 * transform alone, so nothing is laid out while it moves.
 */
function useHeldRows(
  tail: RefObject<HTMLDivElement | null>,
  view: PersonalitiesView | null,
  foot: number,
  onPress?: () => void,
): PersonalitiesView | null {
  const still = useReducedMotion();
  const stood = useRef<{ who: string | null; all: Stood[] } | null>(null);
  const open = view?.open;
  const pressed = view?.pressed;
  const rowOf = (el: HTMLElement, who: string | null) =>
    who === null
      ? null
      : el.querySelector<HTMLElement>(`[data-who="${CSS.escape(who)}"]`);

  useLayoutEffect(() => {
    const was = stood.current;
    stood.current = null;
    const el = tail.current;
    const page = el?.closest<HTMLElement>(".ec-page");
    if (was === null || el === null || page == null) return;
    const box = page.getBoundingClientRect();
    const top = (at: Element) => at.getBoundingClientRect().top - box.top;
    const clear = headOf(page) + AIR;
    const floor = page.clientHeight - foot - AIR;
    const row = rowOf(el, was.who);
    const before = was.all.find((one) => one.el === row);
    let by = 0;
    if (row !== null && before !== undefined)
      by = heldBy({
        was: before.top,
        head: top(row),
        foot: top(row) + row.offsetHeight,
        clear,
        floor,
      });
    else {
      // Everyone in or out: as much of them as there is room for, from the first of them down.
      const first = el.querySelector(".ps-row");
      const all = el.querySelector<HTMLElement>(".ps-all");
      if (first !== null && all !== null) {
        const under = top(all) + all.offsetHeight - floor;
        const over = top(first) - headOf(page) - UNDER_FADE;
        by = over < 0 ? over : Math.max(0, Math.min(under, over));
      }
    }
    // No further up than Finished board, where the log begins and the board would leave its rest.
    if (by !== 0) {
      const home = parseFloat(page.style.getPropertyValue("--home")) || 0;
      page.scrollTop = Math.max(home, page.scrollTop + by);
    }
    if (still) return;
    for (const one of was.all) {
      if (!one.el.isConnected) continue;
      const from = one.top - top(one.el);
      if (Math.abs(from) < 0.5) continue;
      one.el.animate(
        [{ transform: `translateY(${from}px)` }, { transform: "none" }],
        { duration: MOVE_MS, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
      );
    }
  }, [open, pressed, tail, foot, still]);

  if (view === null) return null;
  /** Where everything is, as the finger sees it, part way through the last press's move or not. */
  const stand = (who: string | null) => {
    const el = tail.current;
    const page = el?.closest<HTMLElement>(".ec-page");
    if (el === null || page == null) return;
    const top = page.getBoundingClientRect().top;
    stood.current = {
      who,
      all: [
        ...page.querySelectorAll<HTMLElement>(
          ".ec-log, ol.ec-rows, .ps-row, .ps-all, .crew-finish",
        ),
      ].map((one) => ({ el: one, top: one.getBoundingClientRect().top - top })),
    };
  };
  return {
    ...view,
    press: (userId) => {
      stand(userId);
      onPress?.();
      view.press(userId);
    },
    toggle: () => {
      stand(null);
      view.toggle();
    },
  };
}

/** The titles' row over a phone's page (endgame.css). */
const headOf = (page: HTMLElement): number =>
  parseFloat(page.style.getPropertyValue("--head")) || 0;

/** The titles' row at a phone column's top comes and goes with rest (EndgameColumn.tsx). The place under
 * it does not, so the log keeps to a finger that takes it off the finish. */
export function useKeptHeight(el: HTMLElement | null, there: boolean) {
  const height = useRef(0);
  useLayoutEffect(() => {
    if (!there) height.current = 0;
    if (el === null) return;
    const measure = () => (height.current = el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, there]);
  return height;
}

/** The picks' list goes on the same way under the browser's own scroll. It opens with Finished board where
 * the log has it, and is left alone once the person has moved it. */
export function useTailList({
  g,
  head,
  page,
  tail,
}: {
  g: ColumnGeometry;
  head: RefObject<number>;
  page: RefObject<HTMLDivElement | null>;
  tail: RefObject<HTMLDivElement | null>;
}): void {
  const moved = useRef(false);
  useLayoutEffect(() => {
    const el = page.current;
    const after = tail.current;
    if (el === null || after === null) return;
    const place = () => {
      const rows = el.querySelectorAll<HTMLElement>(".ec-row");
      const last = rows[rows.length - 1];
      el.toggleAttribute("data-goes-on", after.offsetHeight > 0);
      el.style.setProperty("--head", `${head.current}px`);
      after.style.minHeight = "";
      if (last === undefined || after.offsetHeight === 0) return;
      const rest = restLine({
        height: el.clientHeight,
        foot: 0,
        head: head.current,
        pitch: g.pitch,
        line: el.clientHeight / 2,
        before: rows[rows.length - 2]?.offsetHeight ?? 0,
      });
      const middle = last.offsetTop + last.offsetHeight / 2;
      if (middle <= rest) return;
      // Room enough under the last row for it to stand there, however little follows.
      after.style.minHeight = `${el.clientHeight - rest - last.offsetHeight / 2}px`;
      if (!moved.current) el.scrollTop = middle - rest;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    for (const child of after.children) ro.observe(child);
    const mo = new MutationObserver(() => {
      for (const child of after.children) ro.observe(child);
      place();
    });
    mo.observe(after, { childList: true });
    const touched = () => (moved.current = true);
    const by = ["wheel", "pointerdown", "keydown"] as const;
    for (const type of by)
      el.addEventListener(type, touched, { passive: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      for (const type of by) el.removeEventListener(type, touched);
    };
  }, [g, head, page, tail]);
}
