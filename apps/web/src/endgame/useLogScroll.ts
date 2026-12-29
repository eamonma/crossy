// The log and what follows it under the browser's own scroll (ENDGAME-SURFACE.md section 2.4). The page is one
// length in one scroll box, so a finger, a trackpad, a wheel and a throw are the browser's from end to end: a
// throw goes on through the join between the log and what follows it, both ways, and the end gives as every
// page's does on that phone. Nothing here moves the page while a hand has it. What scrolled is read as a row,
// which the board follows, and past the last row there is nothing to do at all.
//
//   a hand    the browser scrolls. In the log the stops are CSS scroll snap on the rows, so a throw is slowed
//             to land on one; what follows is one long stop that rests anywhere (endgame.css)
//   the player   play, a step, a glide: the scroll is written a frame at a time, with the snap off. The part of
//             a pixel a scroll cannot hold goes on the rows as a transform until the page stands
//
// A hand takes the page from the player at once, and the player from a hand. A hand is a wheel, a finger that
// travels, a mouse that drags or a scrolling key, and not what the browser then scrolls: at the top and at
// the end that may be nothing, and a few pixels under a page the player is moving are written over.
//
// A scroll with no hand behind it is nobody's, and is never told: the browser keeps to a stop by itself when
// what is on the page changes size, and says so whenever a busy page gets round to it. A screen reader's own
// scroll and Find in the page look just the same from here. The page is left where they put it, and neither the
// board nor the room moves. (No scrollbar is drawn, so there is none to drag.)
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import type { ColumnGeometry } from "./columnGeometry";
import { inkAt } from "./goRows";
import {
  endness,
  logPage,
  restLine,
  restOf,
  rowAt,
  scrollOf,
} from "./logScroll";
import type { LogPage } from "./logScroll";
import type { EndgamePlayer, Frame } from "./player";
import { useEngine, useFrame } from "./playerContext";

/** Ink off the line: a row reads in full only on the line (Paper's rule, Story's too). */
export const FADE_PX = 40;
/** How long the last row takes to rise when what follows arrives, or play ends, in seconds. */
const RISE_S = 0.5;
/** A room opened finished has what follows from the start, so nothing rises in its first moments. */
const SETTLED_S = 1.2;
/** Where a browser does not say that a scroll is over, it is over after this long with none, in ms, and this
 * many frames. A scroll moves with the frames, so a page that has drawn none has not heard that it stopped. */
const QUIET_MS = 140;
const QUIET_FRAMES = 8;

/** How long a wheel or a key goes on scrolling after it was last heard of, and how soon after a change of
 * size the browser moves the page for it, in ms. */
const ASKED_MS = 400;
const LAID_MS = 250;
/** Each of those is so many frames too, whatever they took: a busy page hears of a scroll by the next few. */
const HEARD_FRAMES = 3;
/** How long a page that may not scroll takes to lose its throw, in ms. */
const STOP_MS = 80;

/** How far the last row has risen, 0 to 1: a caption over the page steps down as it does. */
export type Risen = RefObject<number>;

/** A row a caption is saying, and how far it is up: the row steps back by as much, so the same
 * words are never set twice at once. */
export interface SaidRow {
  readonly row: number;
  readonly up: number;
}

export interface LogScroll {
  /** Finished board where it stands at rest. */
  readonly home: () => void;
  /** The scroll now, and the page put somewhere by a mouse that drags it. */
  readonly at: () => number;
  readonly drag: (scroll: number) => void;
  readonly drop: () => void;
  /** A finger has begun to travel on the page. */
  readonly touch: () => void;
  /** The page is still going from a throw: a finger that stops it presses nothing. */
  readonly going: () => boolean;
}

interface Refs {
  readonly page: RefObject<HTMLDivElement | null>;
  readonly content: RefObject<HTMLDivElement | null>;
  readonly tail: RefObject<HTMLDivElement | null>;
  /** The titles' row's height over a phone's page, or 0. */
  readonly head: RefObject<number>;
  readonly risen: Risen;
}

export function useLogScroll({
  g,
  rows,
  said,
  ...refs
}: Refs & {
  g: ColumnGeometry;
  /** The rows as drawn, measured again when they change. */
  rows: readonly unknown[];
  said: (f: Frame) => SaidRow | null;
}): LogScroll {
  const engine = useEngine();
  const { page, content, tail, head, risen } = refs;
  const now = useRef({ g, said });
  now.current = { g, said };
  const log = useMemo(
    () => makeLog(engine, now, { page, content, tail, head, risen }),
    [engine, page, content, tail, head, risen],
  );
  useLayoutEffect(() => {
    log.measure();
    const ro = new ResizeObserver(log.measure);
    // Not the content itself, whose height is set from what is measured here.
    const rows = content.current?.querySelector<HTMLElement>(".ec-log") ?? null;
    for (const el of [page.current, rows, tail.current])
      if (el !== null) ro.observe(el);
    return () => ro.disconnect();
  }, [log, g, rows, page, content, tail]);
  useEffect(() => log.listen(), [log]);
  useFrame(log.frame);
  return log;
}

function makeLog(
  engine: EndgamePlayer,
  now: RefObject<{ g: ColumnGeometry; said: (f: Frame) => SaidRow | null }>,
  refs: Refs,
) {
  let p: LogPage = logPage({
    height: 0,
    foot: 0,
    line: 0,
    centres: [],
    rest: null,
    bottom: 0,
  });
  let kids: HTMLElement[] = [];
  let inks: number[] = [];
  let there = false;
  let headed = 0;
  let measured = false;

  /** Whose the page is. */
  let by: "player" | "hand" = "player";
  /** Where the player last wanted it, and whether it is on its way. */
  let last = NaN;
  let moving = false;
  /** A hand took it on its way, between two rows, with the snap off: it is brought to rest from here. */
  let loose = false;
  /** Where the hand last left the log: on its way, or on its finished board. */
  let inLog = false;
  let fingers = 0;
  let dragging = false;
  /** When a wheel or a key last asked the browser to scroll, and when the page was last measured. */
  let asked = -Infinity;
  let laid = -Infinity;
  /** The frames drawn, and how many there were at each. */
  let drawn = 0;
  let askedOn = -Infinity;
  let laidOn = -Infinity;
  /** The finger that is down, or was, has travelled. A press alone scrolls nothing. */
  let travelled = false;
  /** The middle button went down: some browsers scroll after the pointer from here to the next press. */
  let wheeled = false;
  /** The player took it from a throw, and nobody has touched it since. */
  let taken = false;
  let timer = 0;
  let turn = 0;
  /** Where the page stood when a wheel or a key asked for a scroll that it has room for and has not begun. */
  let owed: number | null = null;

  let up = 0;
  let speed = 0;
  let born = -1;
  let then = 0;

  const box = () => refs.page.current;
  const want = (f: Frame) => scrollOf(p, f.y, up);

  /** The player puts the page there. */
  const write = (scroll: number) => {
    const el = box();
    if (el === null) return;
    last = scroll;
    const whole = Math.round(scroll);
    el.scrollTop = whole;
    const rest = whole - scroll;
    const rows = refs.content.current;
    if (rows !== null)
      rows.style.transform =
        moving && rest !== 0 ? `translateY(${rest.toFixed(2)}px)` : "";
  };
  const drive = (on: boolean) => {
    moving = on;
    box()?.toggleAttribute("data-driven", on || loose);
    if (!on && refs.content.current !== null)
      refs.content.current.style.transform = "";
  };

  const take = () => {
    if (by === "hand") return;
    by = "hand";
    taken = false;
    loose = moving;
    drive(false);
    follow();
  };
  /** A hand is on the page, whether or not the page can go where it is sent. On the finished board at rest
   * there is no play to take, and what follows the log is only a page. */
  const hand = () => {
    if (!engine.atRestOnFinish()) take();
    if (by === "hand") quiet();
  };
  /** Now is when a person last asked for a scroll. */
  const mark = () => {
    asked = performance.now();
    askedOn = drawn;
  };
  /** Somebody asked for the scroll that the page has just heard of. */
  const isAsked = () =>
    wheeled ||
    (fingers > 0 && travelled) ||
    performance.now() - asked <= ASKED_MS ||
    drawn - askedOn < HEARD_FRAMES;
  /** A hand that asks the browser to scroll, `down` the page or up. */
  const ask = (down: boolean) => {
    const el = box();
    if (el === null) return;
    mark();
    const room = down
      ? el.scrollHeight - el.clientHeight - el.scrollTop
      : el.scrollTop;
    owed = room > 1 ? el.scrollTop : null;
    hand();
  };
  /** The log is where the page is: under the hand, or on its finished board. A hand that has the log on its
   * last row, on the line or risen, holds it there, since it may yet go back up. */
  const follow = () => {
    const at = box()?.scrollTop ?? 0;
    inLog =
      at < p.last - 0.5 || (at <= p.home + 0.5 && !engine.atRestOnFinish());
    if (inLog) engine.dragTo(rowAt(p, at));
    else if (!engine.atRestOnFinish()) {
      // The hand has gone on past the end of the log, which leaves the room there. The rest is only a page.
      engine.dragTo(p.stops.length - 1);
      engine.release(false);
    }
  };
  /** Nothing else has moved the log since: no play, no step, no key, nobody's remote. */
  const isHeld = () =>
    inLog ? engine.frame().instant : engine.atRestOnFinish();
  /** Let go once nothing has scrolled for a while. A scroll starts the wait again. */
  const quiet = (forMs = QUIET_MS, frames = QUIET_FRAMES) => {
    window.clearTimeout(timer);
    const mine = ++turn;
    const from = drawn;
    const look = () => {
      if (mine !== turn) return;
      if (drawn - from < frames) requestAnimationFrame(look);
      else over();
    };
    timer = window.setTimeout(look, forMs);
  };
  /** The browser says that a scroll is over. It may be one of the player's, from before the hand: a hand's
   * own that is still running is heard of again within a frame or two. */
  const ended = () => {
    if (by === "hand") quiet(0, HEARD_FRAMES);
  };

  /** The page has come to rest under a hand. */
  const over = () => {
    window.clearTimeout(timer);
    turn++;
    const el = box();
    if (el === null || by !== "hand" || fingers > 0 || dragging) return;
    // Let go before the browser has begun, and the hand would be told of twice: where it was, and where it went.
    if (owed !== null && performance.now() - asked < ASKED_MS) return quiet();
    owed = null;
    const at = el.scrollTop;
    const rest = restOf(p, at);
    // The snap has done this already, but for a page taken from the player on its way, or let go by a mouse.
    if (loose && Math.abs(rest - at) > 1) {
      el.scrollTo({
        top: rest,
        behavior: engine.reduced ? "auto" : "smooth",
      });
      return quiet();
    }
    // On a row already, it stands there at once.
    const y = rowAt(p, at);
    engine.release(Math.abs(y - Math.round(y)) > 0.02);
    by = "player";
    loose = false;
    last = want(engine.frame());
    drive(false);
  };

  const scrolled = () => {
    const el = box();
    if (el === null) return;
    const at = el.scrollTop;
    if (owed !== null && Math.abs(at - owed) >= 1) owed = null;
    if (by === "player") {
      // What the player wrote comes back as a scroll of its own.
      if (Math.abs(at - Math.round(last)) <= 1.5) return;
      if (!isAsked()) {
        // The browser kept to a stop as something on the page changed size, or this is the last of a throw
        // that the player has taken the page from. The page goes back, but for what follows the log.
        const own =
          taken ||
          performance.now() - laid < LAID_MS ||
          drawn - laidOn < HEARD_FRAMES;
        if (own && (!engine.atRestOnFinish() || at < p.home - 1)) write(last);
        return;
      }
      take();
    } else if (isHeld()) follow();
    else return;
    quiet();
  };

  const measure = () => {
    const el = box();
    const content = refs.content.current;
    const tail = refs.tail.current;
    if (el === null || content === null) return;
    const { g } = now.current;
    const all = [...content.querySelectorAll<HTMLElement>(".ec-row")];
    const first = all[0];
    const end = all[all.length - 1];
    const log = first?.parentElement;
    if (first === undefined || end === undefined || log == null) return;
    // A row sits on its middle; a sentence with its first line on the line.
    const middles = all.map((k) =>
      k.dataset["anchor"] === "first" ? 23 : k.offsetHeight / 2,
    );
    const centres = all.map(
      (k, i) => k.offsetTop - first.offsetTop + middles[i]!,
    );
    laid = performance.now();
    laidOn = drawn;
    headed = refs.head.current;
    there = tail !== null && tail.offsetHeight > 0;
    const height = el.clientHeight;
    const was = p;
    const near = el.scrollTop - p.home;
    p = logPage({
      height,
      foot: g.foot,
      line: g.line,
      centres,
      rest: there
        ? restLine({
            height,
            foot: g.foot,
            head: headed,
            pitch: g.pitch,
            line: g.line,
            before: all[all.length - 2]?.offsetHeight ?? 0,
          })
        : null,
      bottom: there
        ? tail!.offsetTop +
          tail!.offsetHeight -
          (log.offsetTop + end.offsetTop + middles[all.length - 1]!)
        : 0,
    });
    el.toggleAttribute("data-goes-on", there);
    el.style.setProperty("--head", `${headed}px`);
    el.style.setProperty("--home", `${p.home}px`);
    const set = (name: string, px: number) =>
      content.style.setProperty(name, `${px}px`);
    set("--log-pad", p.pad);
    set("--log-to", p.pad + centres[all.length - 1]!);
    set("--log-h", p.pad + end.offsetTop - first.offsetTop + end.offsetHeight);
    set("--log-all", p.end + height);
    if (kids.length !== all.length || kids[0] !== first) inks = [];
    kids = all;
    all.forEach((k, i) => {
      // Where the snap leaves the page is where the player would. The row's own area is a line there and no
      // taller: what follows the log rests anywhere only while no row's area is in sight with it.
      const over = p.pad + centres[i]! - middles[i]! - p.stops[i]!;
      k.style.scrollMarginTop = `${over}px`;
      k.style.scrollMarginBottom = `${1 - over - k.offsetHeight}px`;
    });
    if (by === "hand") return;
    const to = want(engine.frame());
    // Where the page stands is between two stops now: Finished board rises when what follows it arrives. The
    // snap would take the page to the nearest by itself, so it is off until the player has it on one.
    if (measured && near <= 1 && Math.abs(restOf(p, to) - to) > 1) drive(true);
    // Finished board keeps its place with whatever comes in under it, and a page that has gone on past it
    // keeps to what it shows.
    if (measured && !moving && near > 1 && engine.atRestOnFinish())
      el.scrollTop = Math.min(p.end, p.home + near);
    else if (!measured || p.home !== was.home || !engine.atRestOnFinish())
      write(to);
    measured = true;
  };

  const frame = (f: Frame) => {
    const el = box();
    drawn++;
    if (el === null || kids.length === 0) return;
    if (refs.head.current !== headed) measure();
    const t = performance.now() / 1000;
    if (born < 0) born = t;
    const dt = Math.min(0.05, then === 0 ? 0 : t - then);
    then = t;
    const to = there && !f.playing ? 1 : 0;
    if (engine.reduced || t - born < SETTLED_S) {
      up = to;
      speed = 0;
    } else if (up !== to || speed !== 0) {
      // A spring with no bounce, so play or a hand may take over anywhere along it.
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
    const n = p.stops.length;
    refs.risen.current = up * endness(n, f.y);
    const finished = engine.atRestOnFinish();
    // A short phone gives the finish more of its height (endgame.css), but not while a hand has the page or a
    // throw is running: nothing changes size under either.
    if (by === "player" || !measured)
      el.toggleAttribute("data-rests", finished);
    el.toggleAttribute("data-at-end", !f.playing && f.y >= n - 1);

    if (by === "hand" && !isHeld()) {
      // Play or a step has the page now, and a throw still running would go on under it.
      by = "player";
      loose = false;
      last = NaN;
      window.clearTimeout(timer);
      turn++;
      owed = null;
      taken = true;
      asked = -Infinity;
      askedOn = -Infinity;
      travelled = false;
      wheeled = false;
      el.style.overflowY = "hidden";
      window.setTimeout(() => (el.style.overflowY = ""), STOP_MS);
    }
    if (by === "player") {
      const scroll = want(f);
      if (!(Math.abs(scroll - last) < 0.05)) {
        if (!moving) drive(true);
        write(scroll);
      } else if (moving && Math.abs(restOf(p, scroll) - scroll) <= 1) {
        // Standing on a stop, and only there. A glide's first frame has not moved yet, and the snap put back
        // on between two rows would scroll the page by itself, which reads as a hand that nobody has on it.
        drive(false);
        write(scroll);
      }
    }

    const at = scrollOf(p, f.y);
    const said = now.current.said(f);
    for (let i = 0; i < kids.length; i++) {
      let ink = inkAt(p.stops[i]! - at, FADE_PX);
      // A caption's own row steps back while the caption says it, and comes back as it fades.
      if (said !== null && said.row === i) ink *= 1 - said.up;
      if (inks[i] === undefined || Math.abs(inks[i]! - ink) > 0.01) {
        kids[i]!.style.opacity = ink.toFixed(3);
        inks[i] = ink;
      }
    }
  };

  return {
    measure,
    frame,
    listen: () => {
      const el = box();
      if (el === null) return;
      // Before the browser scrolls for either: a page on its way under the player stops where it is.
      const wheel = (e: WheelEvent) => {
        if (!e.ctrlKey && e.deltaY !== 0) ask(e.deltaY > 0);
      };
      const key = (e: KeyboardEvent) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (/^(PageDown|End)$/.test(e.key)) ask(true);
        else if (/^(PageUp|Home)$/.test(e.key)) ask(false);
      };
      const down = (e: TouchEvent) => {
        fingers = e.touches.length;
        if (fingers === 1) travelled = false;
      };
      const travel = () => {
        travelled = true;
        mark();
      };
      const lift = (e: TouchEvent) => {
        fingers = e.touches.length;
        if (travelled) mark();
        if (fingers === 0 && by === "hand") quiet();
      };
      const press = (e: MouseEvent) => {
        wheeled = e.button === 1 && el.contains(e.target as Node);
      };
      const passive = { passive: true } as const;
      window.addEventListener("mousedown", press, true);
      el.addEventListener("scroll", scrolled, passive);
      el.addEventListener("scrollend", ended);
      el.addEventListener("wheel", wheel, passive);
      el.addEventListener("keydown", key);
      el.addEventListener("touchstart", down, passive);
      el.addEventListener("touchmove", travel, passive);
      el.addEventListener("touchend", lift, passive);
      el.addEventListener("touchcancel", lift, passive);
      return () => {
        window.clearTimeout(timer);
        turn++;
        el.removeEventListener("scroll", scrolled);
        el.removeEventListener("scrollend", ended);
        el.removeEventListener("wheel", wheel);
        el.removeEventListener("keydown", key);
        el.removeEventListener("touchstart", down);
        window.removeEventListener("mousedown", press, true);
        el.removeEventListener("touchmove", travel);
        el.removeEventListener("touchend", lift);
        el.removeEventListener("touchcancel", lift);
      };
    },
    home: () =>
      box()?.scrollTo({
        top: p.home,
        behavior: engine.reduced ? "auto" : "smooth",
      }),
    at: () => box()?.scrollTop ?? 0,
    drag: (scroll: number) => {
      const el = box();
      if (el === null) return;
      take();
      loose = true;
      dragging = true;
      el.setAttribute("data-driven", "");
      el.scrollTop = scroll;
    },
    drop: () => {
      dragging = false;
      over();
    },
    touch: () => {
      travelled = true;
      mark();
      hand();
    },
    going: () => by === "hand" && fingers <= 1 && !dragging,
  };
}
