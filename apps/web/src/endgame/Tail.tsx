// What follows Finished board in the log, on the same page and under the same finger (ENDGAME.md 5.10): what
// everyone was like, then the next puzzle. Nothing here stands over the log, so the log never steps away for
// it. Off the finished board it waits under the last row, seen and not pressed: a press there goes to the
// finish first.
//
//   useTailScroll  the log as the player moves it (EndgameColumn.tsx): the last row's place at rest, the
//                  pixels past it, and the finger, wheel, throw and keyboard that move them
//   useTailList    the picks' own list, which the browser scrolls (EndgameList.tsx)
import { forwardRef, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import type { ColumnGeometry } from "./columnGeometry";
import {
  TailScroll,
  endness,
  pastOf,
  restLine,
  rowAt,
  travelOf,
} from "./logScroll";
import { Personalities } from "./personalities/Personalities";
import { usePersonalities } from "./personalities/usePersonalities";
import type { EndgamePlayer, Frame } from "./player";
import { useEngine } from "./playerContext";

/** What follows, or nothing: then the log ends where it always did. */
export const Tail = forwardRef<
  HTMLDivElement,
  { next: ReactNode; away?: boolean; onPress?: () => void }
>(function Tail({ next, away = false, onPress }, ref) {
  const view = usePersonalities();
  return (
    <div ref={ref} className="ec-tail" inert={away}>
      {view !== null && (
        <Personalities
          view={
            onPress === undefined
              ? view
              : {
                  ...view,
                  press: (userId) => {
                    onPress();
                    view.press(userId);
                  },
                }
          }
        />
      )}
      {next}
    </div>
  );
});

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

/** The air kept between the end of the page and the bar. */
const AIR = 10;
/** How long the last row takes to rise when what follows arrives, or play ends, in seconds. */
const RISE_S = 0.5;
/** A room opened finished has what follows from the start, so nothing rises in its first moments. */
const SETTLED_S = 1.2;
/** The least of a sentence that stays above what is kept in sight under it. */
const LEAST_SAID = 88;

export interface TailApi {
  /** Where the page is, in pixels, for a drag to start from. */
  readonly at: () => number;
  /** A finger has taken it to `travel`. */
  readonly drag: (travel: number) => void;
  /** The finger is up, moving at `v` pixels a millisecond down the page. */
  readonly let: (v: number) => void;
  readonly wheel: (dy: number) => void;
  /** Back to Finished board. */
  readonly home: () => void;
  /** The pixels the page stands above where `y` alone would put it, for this frame. */
  readonly raise: (y: number, f: Frame) => number;
}

/** How far the last row has risen, 0 to 1: a caption over the page steps down as it does. */
export type Risen = RefObject<number>;

export function useTailScroll({
  g,
  head,
  page,
  content,
  tail,
  tick,
  centres,
  risen,
}: {
  g: ColumnGeometry;
  head: RefObject<number>;
  page: RefObject<HTMLDivElement | null>;
  content: RefObject<HTMLDivElement | null>;
  tail: RefObject<HTMLDivElement | null>;
  tick: RefObject<HTMLSpanElement | null>;
  centres: RefObject<number[]>;
  risen: Risen;
}): TailApi {
  const engine = useEngine();
  const now = useRef({ g });
  now.current = { g };
  const made = useMemo(
    () =>
      makeTail(engine, now, {
        head,
        page,
        content,
        tail,
        tick,
        centres,
        risen,
      }),
    [engine, head, page, content, tail, tick, centres, risen],
  );

  useLayoutEffect(() => {
    made.measure();
    const ro = new ResizeObserver(made.measure);
    for (const el of [page.current, content.current, tail.current])
      if (el !== null) ro.observe(el);
    return () => ro.disconnect();
  }, [made, g, page, content, tail]);

  // The keyboard and a screen reader bring what they are on into sight. The browser would do it by
  // scrolling the page's own box, which is the player's to move, so its scroll is taken over here.
  useEffect(() => {
    const el = page.current;
    if (el === null) return;
    const scrolled = () => {
      const by = el.scrollTop;
      if (by === 0) return;
      el.scrollTop = 0;
      if (engine.atRestOnFinish()) made.wheel(by);
    };
    const focused = (e: FocusEvent) => {
      const on = e.target as HTMLElement;
      if (tail.current?.contains(on) !== true) return;
      if (!on.matches(":focus-visible")) return;
      scrolled();
      const box = el.getBoundingClientRect();
      const r = on.getBoundingClientRect();
      const top = box.top + head.current + 8;
      const foot = box.bottom - now.current.g.foot - AIR;
      if (r.bottom > foot) made.wheel(r.bottom - foot);
      else if (r.top < top) made.wheel(Math.max(r.top - top, -made.past()));
    };
    el.addEventListener("scroll", scrolled);
    el.addEventListener("focusin", focused);
    return () => {
      el.removeEventListener("scroll", scrolled);
      el.removeEventListener("focusin", focused);
    };
  }, [made, engine, page, tail, head]);
  return made;
}

function makeTail(
  engine: EndgamePlayer,
  now: RefObject<{ g: ColumnGeometry }>,
  refs: {
    head: RefObject<number>;
    page: RefObject<HTMLDivElement | null>;
    content: RefObject<HTMLDivElement | null>;
    tail: RefObject<HTMLDivElement | null>;
    tick: RefObject<HTMLSpanElement | null>;
    centres: RefObject<number[]>;
    risen: Risen;
  },
): TailApi & { measure: () => void; past: () => number } {
  const scroll = new TailScroll();
  const size = { height: 0, before: 0, bottom: 0, there: false };
  /** What stays in sight under a long sentence, and the most it may come up by. */
  let kept: { el: HTMLElement; bottom: number; most: number } | null = null;
  let up = 0;
  let speed = 0;
  let born = -1;
  let last = 0;
  let drawn = "";

  const rest = (): number => {
    const { g } = now.current;
    return size.there
      ? restLine({
          height: size.height,
          foot: g.foot,
          head: refs.head.current,
          pitch: g.pitch,
          line: g.line,
          before: size.before,
        })
      : g.line;
  };
  const max = (): number =>
    size.there
      ? pastOf({
          height: size.height,
          foot: now.current.g.foot + AIR,
          rest: rest(),
          bottom: size.bottom,
        })
      : 0;
  const track = () => ({
    centres: refs.centres.current,
    rise: (now.current.g.line - rest()) * up,
  });
  const end = () => refs.centres.current.length - 1;
  const finish = () => {
    if (!engine.atRestOnFinish()) engine.browse(end(), false);
  };

  return {
    past: () => scroll.past,
    measure() {
      const content = refs.content.current;
      const tail = refs.tail.current;
      const page = refs.page.current;
      if (content === null || page === null) return;
      const rows = content.querySelectorAll<HTMLElement>(".ec-row");
      const last = rows[rows.length - 1];
      size.height = page.clientHeight;
      size.before = rows[rows.length - 2]?.offsetHeight ?? 0;
      size.there = tail !== null && tail.offsetHeight > 0;
      if (last === undefined) return;
      const middle = last.offsetTop + last.offsetHeight / 2;
      page.toggleAttribute("data-goes-on", size.there);
      content.style.setProperty(
        "--log-h",
        `${last.offsetTop + last.offsetHeight}px`,
      );
      const topIn = (el: HTMLElement): number => {
        let y = 0;
        for (
          let at: HTMLElement | null = el;
          at !== null && at !== content;
          at = at.offsetParent as HTMLElement | null
        )
          y += at.offsetTop;
        return y;
      };
      size.bottom =
        tail === null ? 0 : topIn(tail) + tail.offsetHeight - middle;
      const keep = tail?.querySelector<HTMLElement>("[data-open] > .ps-keep");
      if (kept !== null && kept.el !== keep) kept.el.style.transform = "";
      const say = tail?.querySelector<HTMLElement>(".ps-say");
      kept =
        keep == null || say == null
          ? null
          : {
              el: keep,
              bottom: topIn(keep) + keep.offsetHeight - middle,
              most: Math.max(0, say.offsetHeight - LEAST_SAID),
            };
      drawn = "";
    },
    at: () => travelOf(track(), engine.frame().y) + scroll.past,
    drag(travel) {
      const t = track();
      const whole = travelOf(t, end());
      if (travel >= whole) {
        finish();
        scroll.hold(travel - whole, max());
      } else {
        scroll.hold(0, 0);
        engine.dragTo(rowAt(t, travel));
      }
    },
    let(v) {
      scroll.let(engine.atRestOnFinish() ? v : 0);
      engine.release();
    },
    wheel(dy) {
      const resting = engine.atRestOnFinish();
      const left = resting ? scroll.by(dy, max()) : dy;
      if (left === 0) return;
      const t = track();
      const to = travelOf(t, engine.frame().y) + left;
      const whole = travelOf(t, end());
      if (to >= whole) {
        finish();
        scroll.by(to - whole, max());
      } else engine.dragTo(rowAt(t, to));
    },
    home: () => scroll.by(-scroll.past, 0),
    raise(y, f) {
      const t = performance.now() / 1000;
      if (born < 0) born = t;
      const dt = Math.min(0.05, last === 0 ? 0 : t - last);
      last = t;
      const to = size.there && !f.playing ? 1 : 0;
      if (engine.reduced || t - born < SETTLED_S) {
        up = to;
        speed = 0;
      } else if (up !== to || speed !== 0) {
        // A spring with no bounce, so play or a finger may take over anywhere along it.
        const w = (2 * Math.PI) / RISE_S;
        for (let left = dt; left > 0; left -= 0.004) {
          const s = Math.min(left, 0.004);
          speed += (-w * w * (up - to) - 2 * w * speed) * s;
          up += speed * s;
        }
        if (Math.abs(up - to) < 0.001 && Math.abs(speed) < 0.01) {
          up = to;
          speed = 0;
        }
      }
      // A short phone gives the finish more of its height (endgame.css). A finger that takes the log off
      // the finish keeps that height until it lifts, so nothing moves under it.
      if (engine.atRestOnFinish())
        refs.page.current?.setAttribute("data-rests", "");
      else if (!f.instant) refs.page.current?.removeAttribute("data-rests");
      const at = rest();
      const near = endness(refs.centres.current.length, y);
      const rise = up * near;
      refs.risen.current = rise;
      const past = scroll.frame(dt, near === 1 ? max() : 0);
      const { g } = now.current;
      const raise = (g.line - at) * rise + past;
      const key = `${raise.toFixed(2)}:${rise.toFixed(3)}:${refs.head.current}`;
      if (key !== drawn) {
        drawn = key;
        const page = refs.page.current;
        const tick = refs.tick.current;
        const tail = refs.tail.current;
        page?.style.setProperty(
          "--log-top",
          `${(refs.head.current * rise).toFixed(1)}px`,
        );
        page?.style.setProperty(
          "--log-fade",
          `${(14 + 42 * rise * Math.max(0, 1 - past / 40)).toFixed(1)}px`,
        );
        if (tick !== null) {
          tick.style.transform = `translateY(${(-raise).toFixed(2)}px)`;
          // It marks the row the board stands at, and leaves with that row.
          tick.style.opacity =
            past > 0 ? String(Math.max(0, 1 - past / 24)) : "";
        }
        if (tail !== null)
          tail.style.opacity =
            rise === 1 ? "" : (0.42 + 0.58 * rise).toFixed(3);
        if (kept !== null) {
          const under = at + kept.bottom - past - (size.height - g.foot);
          const by = Math.min(kept.most, Math.max(0, under));
          kept.el.style.transform = by > 0 ? `translateY(${-by}px)` : "";
          kept.el.toggleAttribute("data-kept", by > 0);
        }
      }
      return raise;
    },
  };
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
      el.style.setProperty("--log-top", `${head.current}px`);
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
