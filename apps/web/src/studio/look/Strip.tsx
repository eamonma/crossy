// The boards along the foot, from the one people solve to the one they finish on, and between two how the first becomes
// the second, as wide as it is long. A board is pressed to be worked on. What is between two is pressed to be seen, and
// dragged along to go through by hand.
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { PointerEvent } from "react";
import { PlusIcon } from "@radix-ui/react-icons";
import { Looks } from "@crossy/studio";
import type { Look } from "@crossy/protocol/studio";
import { Still } from "./board/Still";
import type { View } from "./board/Still";
import type { Play } from "./play";
import { whereAt } from "./scene";
import type { Scene } from "./scene";
import { boardName, sayStep, seconds, shorterSteps, words } from "./words";

/** What the grid shows, and what the panel is about: a board, or the way to one. */
export type At = { readonly board: number } | { readonly to: number };
export const kOf = (at: At): number => ("board" in at ? at.board : at.to);

let pen: CanvasRenderingContext2D | null | undefined;
/** How wide these words are drawn. */
function widthOf(text: string, px: number, family: string): number {
  pen ??= document.createElement("canvas").getContext("2d");
  if (pen === null || pen === undefined) return text.length * px * 0.55;
  pen.font = `${px}px ${family}`;
  return pen.measureText(text).width;
}

/** The strip is this long from end to end before it has to draw time any closer. */
const ROOM_MS = 12_000;
const GAP = 6;
/** On both sides of the words. */
const PAD = 12;
const NARROW = 600;

type Held =
  | {
      readonly kind: "scrub";
      readonly x: number;
      readonly k: number;
      moved: boolean;
    }
  | {
      readonly kind: "time";
      readonly x: number;
      readonly k: number;
      readonly ms: number;
      readonly gesture: string;
    }
  | {
      readonly kind: "board";
      readonly x: number;
      readonly k: number;
      readonly grab: number;
      readonly gesture: string;
      moved: boolean;
    };

export const Strip = memo(function Strip({
  scene,
  play,
  at,
  disabled,
  onBoard,
  onStep,
  onScrub,
  onLook,
  onAdd,
}: {
  scene: Scene;
  play: Play;
  at: At;
  disabled: boolean;
  onBoard: (k: number) => void;
  onStep: (k: number) => void;
  onScrub: (ms: number) => void;
  onLook: (look: Look, gesture: string) => void;
  onAdd: (k: number) => void;
}) {
  const { look, board, past, starts, times, holds, length } = scene;
  const { grid } = board;
  const track = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(900);
  useLayoutEffect(() => {
    const el = track.current!;
    const see = (): void => setWide(el.clientWidth);
    see();
    const watch = new ResizeObserver(see);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // The words are measured again once their face has come.
  const [, faced] = useState(false);
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => live && faced(true));
    return () => {
      live = false;
    };
  }, []);

  const count = look.boards.length;
  const small = wide < NARROW;
  const thumb = small ? 64 : 84;
  const pool = wide - count * thumb - (count - 1) * 2 * GAP;
  // A phone has room for two boards and the words between them, and scrolls for more.
  const least = small ? Math.max(104, Math.min(132, pool / (count - 1))) : 124;
  const scale = Math.max(least * (count - 1), pool) / Math.max(ROOM_MS, length);
  /** Where everything stands. */
  const boards: number[] = [];
  const gaps: { readonly left: number; readonly width: number }[] = [];
  let whole = 0;
  for (let k = 0; k < count; k += 1) {
    if (k > 0) {
      const width = Math.max(least, times[k]! * scale);
      gaps.push({ left: whole + GAP, width });
      whole += width + 2 * GAP;
    }
    boards.push(whole);
    whole += thumb;
  }

  // The board that is worked on is always in sight.
  const on = kOf(at);
  const toward = "to" in at;
  useEffect(() => {
    const el = track.current!;
    const left = boards[on];
    if (left === undefined || el.scrollWidth <= el.clientWidth) return;
    if (left < el.scrollLeft + 20 || left + 90 > el.scrollLeft + el.clientWidth)
      el.scrollTo({
        left: toward ? left - el.clientWidth * 0.8 : left - 60,
        behavior: "smooth",
      });
    // Where the boards stand follows from these.
  }, [on, toward, count]);

  const msAt = (px: number): number => {
    for (let k = 1; k < count; k += 1) {
      const gap = gaps[k - 1]!;
      const start = starts[k]! - times[k]!;
      if (px < gap.left + gap.width)
        return start + Math.max(0, (px - gap.left) / gap.width) * times[k]!;
      if (px < boards[k]! + thumb)
        return starts[k]! + Math.max(0, (px - boards[k]!) / thumb) * holds[k]!;
    }
    return length;
  };
  const headAt = (ms: number): number => {
    const { k, p, held } = whereAt(scene, ms);
    return p < 1
      ? gaps[k - 1]!.left + gaps[k - 1]!.width * p
      : k === 0
        ? 0
        : boards[k]! + thumb * held;
  };

  const held = useRef<Held | null>(null);
  const [lifted, setLifted] = useState<{
    readonly k: number;
    readonly left: number;
  } | null>(null);
  const [sizing, setSizing] = useState(false);
  const within = (e: { clientX: number }): number =>
    e.clientX -
    track.current!.getBoundingClientRect().left +
    track.current!.scrollLeft;
  const start = (e: PointerEvent<HTMLElement>, next: Held): void => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = next;
  };
  /** A press was followed, so the click that ends it is not one. */
  const followed = useRef(false);
  const move = (e: PointerEvent): void => {
    const h = held.current;
    if (h === null) return;
    const px = within(e);
    if (h.kind === "scrub") {
      if (!h.moved && Math.abs(px - h.x) < 4) return;
      h.moved = true;
      onScrub(msAt(px));
    } else if (h.kind === "time") {
      setSizing(true);
      const others = length - times[h.k]!;
      const ms = Math.round((h.ms + (px - h.x) / scale) / 50) * 50;
      onLook(
        Looks.setTime(
          look,
          h.k,
          Math.min(Looks.MOST.ms - others, Math.max(200, ms)),
        ),
        h.gesture,
      );
    } else {
      if (!h.moved && Math.abs(px - h.x) < 6) return;
      h.moved = true;
      const left = px - h.grab;
      const middle = left + thumb / 2;
      // It changes places with the next board once it is past that one's middle.
      const k = lifted?.k ?? h.k;
      const to =
        k + 1 < count - 1 && middle > boards[k + 1]! + thumb / 2
          ? k + 1
          : k - 1 > 0 && middle < boards[k - 1]! + thumb / 2
            ? k - 1
            : k;
      if (to !== k) onLook(Looks.moveBoard(look, k, to), h.gesture);
      setLifted({ k: to, left });
    }
  };
  const drop = (): void => {
    const h = held.current;
    held.current = null;
    setSizing(false);
    if (h === null) return;
    followed.current = h.kind === "time" || h.moved;
    if (h.kind === "board" && h.moved) {
      onBoard(lifted?.k ?? h.k);
      setLifted(null);
    } else if (h.kind === "time") onStep(h.k);
  };
  const events = {
    onPointerMove: move,
    onPointerUp: drop,
    onPointerCancel: drop,
  };
  const clicked = (run: () => void) => () => {
    if (followed.current) followed.current = false;
    else run();
  };

  const view: View = {
    x: -Math.max(0.3, past[3]),
    y: -Math.max(0.3, past[0]),
    w: grid.cols + Math.max(0.3, past[3]) + Math.max(0.3, past[1]),
    h: grid.rows + Math.max(0.3, past[0]) + Math.max(0.3, past[2]),
  };
  const family =
    track.current === null
      ? "sans-serif"
      : getComputedStyle(track.current).fontFamily;
  /** What a space between two boards says: whole, or in fewer words, and never cut. */
  const saidIn = (k: number, room: number) => {
    const fits = (text: string): boolean =>
      widthOf(text, small ? 12 : 14, family) <= room;
    const both = sayStep(look, k, grid);
    if (fits(both)) return { said: both, more: 0 };
    const all = shorterSteps(look, k, grid);
    const i = all.findIndex(fits);
    const changes = Looks.changesTo(look, k, grid).length;
    return {
      said: all[i] ?? all.at(-1)!,
      // The last of them has counted them all.
      more: i < 0 || i === all.length - 1 ? 0 : changes - 1,
    };
  };
  return (
    <div
      ref={track}
      className="sl-strip"
      role="group"
      aria-label={words.board.strip}
      data-moving={sizing || lifted !== null || undefined}
      style={{ ["--thumb" as string]: `${thumb}px` }}
    >
      <div style={{ width: whole }}>
        {look.boards.map(({ id }, k) => {
          const mine = lifted?.k === k;
          const ends = k === 0 || k === count - 1;
          return (
            <button
              key={id}
              type="button"
              className="sl-board"
              style={{ left: mine ? lifted.left : boards[k] }}
              aria-pressed={"board" in at && at.board === k}
              data-lifted={mine || undefined}
              onClick={clicked(() => onBoard(k))}
              {...(!ends &&
                !disabled && {
                  onPointerDown: (e: PointerEvent<HTMLElement>) =>
                    start(e, {
                      kind: "board",
                      x: within(e),
                      k,
                      grab: within(e) - boards[k]!,
                      gesture: `${e.timeStamp}`,
                      moved: false,
                    }),
                  ...events,
                })}
              onKeyDown={(e) => {
                const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                if (by === undefined || boards[k + by] === undefined) return;
                e.preventDefault();
                e.stopPropagation();
                // With Shift the board itself goes, as it does when it is dragged.
                if (e.shiftKey && !ends && !disabled)
                  onLook(Looks.moveBoard(look, k, k + by), "keys");
                onBoard(k + by);
                const all =
                  track.current!.querySelectorAll<HTMLElement>(".sl-board");
                all[k + by]?.focus();
              }}
            >
              <span>
                <Still scene={scene} ms={starts[k]!} view={view} written />
              </span>
              <span>{boardName(look, k)}</span>
              {holds[k]! > 0 && !ends && <i>{seconds(holds[k]!)}</i>}
            </button>
          );
        })}
        {gaps.map(({ left, width }, i) => {
          const k = i + 1;
          const mine = "to" in at && at.to === k;
          const long = times[k]!;
          const { said, more } = saidIn(k, width - 2 * PAD - 1);
          return (
            <div
              key={look.boards[k]!.id}
              className="sl-gap"
              data-on={mine || undefined}
              data-none={long === 0 || undefined}
              data-narrow={width < 200 || undefined}
              style={{ left, width }}
            >
              <button
                type="button"
                aria-pressed={mine}
                aria-label={words.change.both({
                  first: sayStep(look, k, grid),
                  second: seconds(long),
                })}
                onClick={clicked(() => onStep(k))}
                onPointerDown={(e) =>
                  start(e, { kind: "scrub", x: within(e), k, moved: false })
                }
                {...events}
              >
                <span>{said}</span>
                {long > 0 && (
                  <i>
                    {more > 0
                      ? words.change.more({ count: more, time: seconds(long) })
                      : seconds(long)}
                  </i>
                )}
              </button>
              {long > 0 && !disabled && (
                <span
                  className="sl-gap-edge"
                  title={words.time.longer}
                  onPointerDown={(e) =>
                    start(e, {
                      kind: "time",
                      x: within(e),
                      k,
                      ms: long,
                      gesture: `${e.timeStamp}`,
                    })
                  }
                  {...events}
                />
              )}
              {mine && long > 0 && !disabled && Looks.hasRoom(look) && (
                <button
                  type="button"
                  className="sl-gap-add"
                  aria-label={words.board.add}
                  onClick={() => onAdd(k)}
                >
                  <PlusIcon />
                </button>
              )}
            </div>
          );
        })}
        <Head play={play} at={headAt} />
      </div>
    </div>
  );
});

/** Where the clock is. It alone is drawn again as the ending plays. */
function Head({ play, at }: { play: Play; at: (ms: number) => number }) {
  const ms = useSyncExternalStore(play.subscribe, () => play.read().ms);
  return ms === null ? null : (
    <span
      className="sl-head"
      style={{ translate: `${at(ms)}px 0` }}
      aria-hidden
    />
  );
}
