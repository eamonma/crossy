// The play (design/post-game/ENDGAME-SURFACE.md section 2): the board and a log. Pressing play
// runs the log past a fixed line, and the board shows the moment under the line.
//
// The log is the position. Play moves the log along the schedule's smoothed path and reads the
// board off where the log is drawn (pace.ts `drawnAt`); a finger scrolls the log and the board
// is read off the same place by the same function (`boardAt`); a step travels the log and the
// board follows it. Nothing here keeps a second clock for the board, and what is lit is
// `litCells` of the row at rest under the line.
//
// Frames never pass through React. The clock, the counts, the row in full ink and every square
// are written straight to the DOM; React hears only the discrete facts (playing or not, which
// word is open).
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  PauseIcon,
  PlayIcon,
  TrackNextIcon,
  TrackPreviousIcon,
} from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import type { Puzzle } from "../domain/types";
import { spokenMoment } from "./EndgameMoments";
import { EndgameStage } from "./EndgameStage";
import { picksOfWord, wordKey, wordsInOrder } from "./logRows";
import type { GridWord, LogRow, RowWord } from "./logRows";
import { isClearTap, spokenRows, TAP_MS, TAP_PX, wordAt } from "./logTouch";
import type { Press } from "./logTouch";
import {
  boardAt,
  boardDrawn,
  buildSchedule,
  buildTrack,
  drawnAt,
  GLIDE_MS,
  LINE,
  litCells,
  PLAY,
  playSecondAt,
  rowCrossed,
  rowNearest,
  RUN_UP,
  skipAhead,
  STEP_REPEAT_MS,
  stepRow,
} from "./pace";
import type { People } from "./people";
import { PickCaption } from "./PickCaption";
import type { PlayLog } from "./playLog";
import { clockDigits } from "./sentences";
import type { RenderedPick } from "./sentences";
import { StageBoard } from "./StageBoard";
import type { StageBoardApi } from "./StageBoard";
import { WordDetail } from "./WordDetail";

/** A log within this many pixels of a row's centre is at rest on it. */
const AT_REST_PX = 1.5;
/** How long a scroll must be still before the row under the line is lit. */
const SETTLE_MS = 160;
/** A swipe on the log steps between picks: far enough, or fast enough. */
const SWIPE_PX = 45;
const SWIPE_PX_PER_MS = 0.11;
/** A word tapped this soon after a touch took the log from play still resumes play. */
const RESUME_WINDOW_MS = 700;

const easeOut = (x: number): number => 1 - Math.pow(1 - x, 3);

/** A measuring hook for scripted runs, which time what is on screen against it (the board and
 * the log are one position, and a script is how that is checked in a real browser). Absent
 * unless a script puts it on the window before the page loads. `attach` hands it what this
 * component already holds (the rows, the schedule and the log, typed letters included);
 * `frame` carries positions and timings only. */
interface Probe {
  attach(info: object): void;
  frame(playSecond: number, pos: number): void;
}
const probe = (): Probe | undefined =>
  (window as unknown as { __endgameProbe?: Probe }).__endgameProbe;

/** True while focus sits in a form control or the event carries a modifier: keys are not ours. */
function keysBusy(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return true;
  const t = e.target as HTMLElement | null;
  if (!t || typeof t.tagName !== "string") return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;
}

/** A held button steps once, waits, then repeats: holding means "again". */
function useHoldRepeat(fn: (how: "travel" | "key") => void) {
  const timer = useRef<number | null>(null);
  const latest = useRef(fn);
  latest.current = fn;
  const stop = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      latest.current("travel");
      const again = (): void => {
        latest.current("travel");
        timer.current = window.setTimeout(again, STEP_REPEAT_MS[1]);
      };
      timer.current = window.setTimeout(again, STEP_REPEAT_MS[0]);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    // A click with no pointer behind it is the keyboard or a screen reader, and lands at
    // once: the hands are ahead of any animation.
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 0) latest.current("key");
    },
  };
}

/** The letters of a word as they stood when it was finished, each tinted by who placed it. */
function Chips({ word, people }: { word: RowWord; people: People }) {
  return (
    <span className="eg-chips ph-no-capture" aria-hidden>
      {word.chips.map((chip, i) => (
        <span key={i} className="eg-chip">
          <i style={{ background: people.colorOf(chip.owner) }} />
          <b>{chip.letter.charAt(0)}</b>
        </span>
      ))}
    </span>
  );
}

export function EndgamePlay({
  puzzle,
  log,
  rows,
  picks,
  words,
  people,
}: {
  puzzle: Puzzle;
  log: PlayLog;
  rows: readonly LogRow[];
  picks: readonly RenderedPick[];
  words: ReadonlyMap<string, GridWord>;
  people: People;
}) {
  const schedule = useMemo(() => buildSchedule(rows, log), [rows, log]);
  const playable = puzzle.cols * puzzle.rows - puzzle.blocks.size;
  const endRow = rows.length - 1;

  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  /** The word on show in the detail, or null when the log has the space. */
  const [detail, setDetail] = useState<RowWord | null>(null);
  const detailRef = useRef<RowWord | null>(null);
  detailRef.current = detail;

  const board = useRef<StageBoardApi>(null);
  const logEl = useRef<HTMLDivElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const clockEl = useRef<HTMLSpanElement>(null);
  const leftEl = useRef<HTMLSpanElement>(null);
  const countEl = useRef<HTMLSpanElement>(null);
  const liveEl = useRef<HTMLDivElement>(null);

  const centres = useRef<number[]>([]);
  /** The row in full ink. */
  const now = useRef(-1);
  /** The position the board shows. */
  const pos = useRef(log.count);
  /** True while play, a step or a word detail has the log, and a scroll event is not a finger. */
  const driven = useRef(false);
  const expected = useRef(-1);
  const settle = useRef<number | null>(null);
  const frame = useRef<number | null>(null);
  const playhead = useRef(0);
  /** A press on the board holds play still for as long as it lasts. */
  const held = useRef(false);
  /** The row whose squares are lit, -1 for none, -2 for not yet known. */
  const lit = useRef(-2);
  /** When a touch last took the log from play, so a tap on a word mid-play still resumes. */
  const tookAt = useRef(-1e9);
  const resume = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const lastCell = useRef<number | null>(null);

  const colorOf = useCallback(
    (userId: string | null) => people.colorOf(userId),
    [people],
  );
  const dots = useMemo(
    () => new Set(picks.flatMap((p) => p.pick.cells)),
    [picks],
  );

  // ---- Writing a position to the screen --------------------------------------------------

  /** The board, the clock and the count at one position. */
  const show = useCallback(
    (at: number, flash: boolean) => {
      pos.current = at;
      if (detailRef.current === null) board.current?.paint(at, flash);
      const clock = clockEl.current;
      if (clock) {
        const text = clockDigits(log.toSeconds(at));
        if (clock.textContent !== text) clock.textContent = text;
      }
      const count = countEl.current;
      if (count) {
        const text = Copy.endgame.play.placed({
          placed: log.placed[log.indexAt(at)] ?? 0,
          total: playable,
        });
        if (count.textContent !== text) count.textContent = text;
      }
    },
    [log, playable],
  );

  /** "plays in 0:48" at rest, "0:31 left" anywhere else. */
  const showLeft = useCallback(
    (u: number) => {
      const el = leftEl.current;
      if (!el) return;
      const remaining = schedule.total - u;
      const text =
        u <= 0.01 || remaining <= 0.01
          ? Copy.endgame.play.length({ time: clockDigits(schedule.total) })
          : Copy.endgame.play.left({ time: clockDigits(remaining) });
      if (el.textContent !== text) el.textContent = text;
    },
    [schedule],
  );

  const measure = useCallback(() => {
    const el = logEl.current;
    if (!el) return;
    centres.current = [...el.querySelectorAll<HTMLElement>("[data-row]")].map(
      (r) => r.offsetTop + r.offsetHeight / 2,
    );
  }, []);

  const lineY = (el: HTMLElement): number =>
    el.scrollTop + el.clientHeight * LINE;

  /** Put a row in full ink. */
  const ink = useCallback((row: number) => {
    const el = logEl.current;
    if (!el || row === now.current) return;
    const all = el.querySelectorAll<HTMLElement>("[data-row]");
    all[now.current]?.removeAttribute("data-now");
    all[row]?.setAttribute("data-now", "");
    now.current = row;
  }, []);

  /** Light the squares of the row at rest under the line; -1 lifts the light. */
  const light = useCallback(
    (row: number) => {
      if (row === lit.current) return;
      lit.current = row;
      const cells = litCells(row < 0 ? undefined : rows[row]);
      board.current?.spotlight(cells.length > 0 ? cells : null);
    },
    [rows],
  );

  /** What the image of the board says, and whether the pick dots show. Never per frame. */
  const describe = useCallback(() => {
    const b = board.current;
    if (!b) return;
    b.setRest(
      !playingRef.current &&
        detailRef.current === null &&
        now.current === endRow &&
        pos.current >= log.count,
    );
    b.setLabel(
      Copy.endgame.board.moment({
        time: clockDigits(log.toSeconds(pos.current)),
        placed: log.placed[log.indexAt(pos.current)] ?? 0,
        total: playable,
      }),
    );
  }, [endRow, log, playable]);

  const stopDriving = useCallback(() => {
    driven.current = false;
    expected.current = -1;
    logEl.current?.removeAttribute("data-driven");
  }, []);

  const startDriving = useCallback(() => {
    driven.current = true;
    logEl.current?.setAttribute("data-driven", "");
  }, []);

  const cancelFrame = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);

  const cancelSettle = useCallback(() => {
    if (settle.current !== null) window.clearTimeout(settle.current);
    settle.current = null;
  }, []);

  /** The log has come to rest somewhere: light the row under the line if it sits on it. */
  const settled = useCallback(() => {
    const el = logEl.current;
    if (!el || detailRef.current !== null) return;
    board.current?.setInstant(false);
    const centre = centres.current[now.current];
    const onRow = centre !== undefined && Math.abs(centre - lineY(el)) < 3;
    light(onRow ? now.current : -1);
    describe();
  }, [light, describe]);

  /** Put a row under the line at once, with the board at its moment. */
  const land = useCallback(
    (row: number) => {
      const el = logEl.current;
      const centre = centres.current[row];
      if (!el || centre === undefined) return;
      el.scrollTop = centre - el.clientHeight * LINE;
      expected.current = el.scrollTop;
      ink(row);
      // Landing is a cut, not a fade: the hands are ahead of any animation.
      board.current?.setInstant(true);
      show(schedule.at[row] ?? log.count, false);
      showLeft(row === endRow ? 0 : (schedule.legs[row]?.arrive ?? 0));
      lit.current = -2;
      light(row);
      describe();
      requestAnimationFrame(() => board.current?.setInstant(false));
    },
    [ink, show, showLeft, light, describe, schedule, log, endRow],
  );

  // ---- Play ------------------------------------------------------------------------------

  /** A touch, a wheel, a key or a step takes the log, wherever play was. */
  const grab = useCallback(() => {
    cancelFrame();
    if (playingRef.current) {
      tookAt.current = performance.now();
      playingRef.current = false;
      held.current = false;
      setPlaying(false);
    }
    stopDriving();
  }, [cancelFrame, stopDriving]);

  /** Play from where the log sits, on the schedule's clock. */
  const play = useCallback(() => {
    const el = logEl.current;
    if (!el) return;
    cancelFrame();
    cancelSettle();
    measure();
    let shown = lineY(el);
    let u = playSecondAt(schedule, centres.current, shown, AT_REST_PX);
    if (u >= schedule.total - 0.01) {
      // From the finished board, play starts again at the top.
      u = 0;
      shown = (centres.current[0] ?? RUN_UP) - RUN_UP;
    }
    playhead.current = u;
    let tracked = centres.current;
    let track = buildTrack(schedule, tracked, PLAY.SMOOTH);
    // Where the log sat against where the path starts it. The difference melts away over the
    // first frames, and the board follows the log as drawn, so the two never part.
    let offset = shown - track.y(u);
    startDriving();
    playingRef.current = true;
    held.current = false;
    setPlaying(true);
    board.current?.setInstant(false);
    board.current?.setRest(false);
    lit.current = -2;
    let last = performance.now();
    const tick = (t: number): void => {
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      if (!held.current) playhead.current += dt;
      const at = playhead.current;
      // The path is averaged either side of the moment, so the log settles on the last row
      // half a window after the schedule ends.
      if (at >= schedule.total + PLAY.SMOOTH / 2) {
        frame.current = null;
        playingRef.current = false;
        setPlaying(false);
        stopDriving();
        // Hand the log back, at rest on the finished board.
        land(endRow);
        return;
      }
      const c = centres.current;
      if (c !== tracked) {
        tracked = c;
        track = buildTrack(schedule, c, PLAY.SMOOTH);
      }
      offset = Math.abs(offset) < 0.05 ? 0 : offset * Math.exp(-dt / 0.05);
      // One position: the log where the path draws it, and the board read off that place.
      const d = drawnAt(schedule, log, track, c, at, offset);
      el.scrollTop = d.y - el.clientHeight * LINE;
      expected.current = el.scrollTop;
      // The board is read off the log as drawn, so the place to read it from is where the
      // browser put the log (it keeps scroll offsets on whole pixels), not where the path
      // asked for it. A row within half a device pixel of the line is drawn on it. Without
      // this a letter can land a frame after its row's centre is already on the line.
      const y = lineY(el) + 0.5 / (window.devicePixelRatio || 1);
      const landed = boardDrawn(schedule, log, c, at, y, d.rest, offset !== 0);
      // A row comes into full ink on the frame its centre reaches the line, which is the
      // frame its last letter lands.
      const crossed = rowCrossed(c, y);
      if (crossed >= 0) ink(crossed);
      // What is lit belongs to the row at rest under the line.
      light(d.rest);
      showLeft(Math.min(at, schedule.total));
      show(landed, true);
      probe()?.frame(at, landed);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [
    schedule,
    log,
    endRow,
    measure,
    cancelFrame,
    cancelSettle,
    startDriving,
    stopDriving,
    ink,
    light,
    show,
    showLeft,
    land,
  ]);

  const pause = useCallback(() => {
    grab();
    // Letting go mid-travel, the log snaps to a row and its scroll does the rest. If it was
    // already on one, nothing scrolls, so settle here.
    cancelSettle();
    settle.current = window.setTimeout(settled, SETTLE_MS);
  }, [grab, cancelSettle, settled]);

  const toggle = useCallback(() => {
    if (playingRef.current) pause();
    else play();
  }, [pause, play]);

  // ---- The log under a finger -------------------------------------------------------------

  const onScroll = (): void => {
    const el = logEl.current;
    if (!el) return;
    // Play and a step mark their own rows, on the frames they draw.
    if (driven.current) return;
    if (Math.abs(el.scrollTop - expected.current) < AT_REST_PX) return;
    expected.current = -1;
    const y = lineY(el);
    ink(rowNearest(centres.current, y));
    // No fade while the finger drives: the board is the scrub.
    board.current?.setInstant(true);
    board.current?.setRest(false);
    show(boardAt(schedule, log, centres.current, y, AT_REST_PX), false);
    showLeft(playSecondAt(schedule, centres.current, y, AT_REST_PX));
    light(-1);
    cancelSettle();
    settle.current = window.setTimeout(settled, SETTLE_MS);
  };

  /** Travel to a row over GLIDE, the board following the log all the way. */
  const glideTo = useCallback(
    (row: number) => {
      const el = logEl.current;
      const centre = centres.current[row];
      if (!el || centre === undefined) return;
      grab();
      cancelSettle();
      const from = el.scrollTop;
      const to = centre - el.clientHeight * LINE;
      if (Math.abs(to - from) < AT_REST_PX) {
        land(row);
        return;
      }
      startDriving();
      board.current?.setInstant(false);
      board.current?.setRest(false);
      light(-1);
      const start = performance.now();
      const tick = (t: number): void => {
        const x = Math.min(1, (t - start) / GLIDE_MS);
        if (x >= 1) {
          frame.current = null;
          stopDriving();
          land(row);
          return;
        }
        el.scrollTop = from + (to - from) * easeOut(x);
        expected.current = el.scrollTop;
        const y = lineY(el);
        ink(rowNearest(centres.current, y));
        show(boardAt(schedule, log, centres.current, y), true);
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    },
    [
      grab,
      cancelSettle,
      startDriving,
      stopDriving,
      land,
      light,
      ink,
      show,
      schedule,
      log,
    ],
  );

  /** Land on a row at once: a key. */
  const jumpTo = useCallback(
    (row: number) => {
      grab();
      cancelSettle();
      land(row);
    },
    [grab, cancelSettle, land],
  );

  /** Step between picks. A button or a swipe travels there; a key lands at once. */
  const step = useCallback(
    (direction: 1 | -1, how: "travel" | "key") => {
      const target = stepRow(rows, Math.max(0, now.current), direction);
      if (how === "key") jumpTo(target);
      else glideTo(target);
      // While play runs nothing is announced; a step says its sentence, politely.
      const row = rows[target];
      if (liveEl.current && row !== undefined && row.kind !== "word")
        liveEl.current.textContent = spokenMoment(
          row.kind === "pick" ? row.pick : null,
        );
    },
    [rows, jumpTo, glideTo],
  );

  /** The log as a screen reader reaches it: every row one element, in order. */
  const spoken = useMemo(() => spokenRows(rows), [rows]);

  // ---- Rest, and what a change of inputs does ---------------------------------------------

  // At rest the log sits on its last row: the finished board.
  useLayoutEffect(() => {
    const el = logEl.current;
    if (!el) return;
    cancelFrame();
    playingRef.current = false;
    setPlaying(false);
    stopDriving();
    measure();
    now.current = -1;
    land(endRow);
    const resize = new ResizeObserver(() => {
      const before = centres.current[now.current];
      measure();
      // A new layout keeps the row under the line where it was, unless something is driving.
      const after = centres.current[now.current];
      if (
        driven.current ||
        before === undefined ||
        after === undefined ||
        before === after
      )
        return;
      el.scrollTop = after - el.clientHeight * LINE;
      expected.current = el.scrollTop;
    });
    resize.observe(el);
    const inner = el.querySelector("[data-rows]");
    if (inner) resize.observe(inner);
    return () => resize.disconnect();
  }, [rows, schedule, endRow, measure, land, cancelFrame, stopDriving]);

  useEffect(() => {
    probe()?.attach({ rows, schedule, log });
  }, [rows, schedule, log]);

  // New colours (the theme changed) repaint what stands.
  useEffect(() => {
    if (detailRef.current !== null) return;
    board.current?.invalidate();
    board.current?.paint(pos.current, false);
  }, [people]);

  useEffect(
    () => () => {
      cancelFrame();
      cancelSettle();
    },
    [cancelFrame, cancelSettle],
  );

  // ---- The word detail --------------------------------------------------------------------

  /** Every word that can be opened, in the order the log meets them. */
  const openable = useMemo(() => wordsInOrder(rows), [rows]);
  const wordsAt = useMemo(() => {
    const at = new Map<number, RowWord[]>();
    for (const word of openable)
      for (const cell of word.cells)
        at.set(cell, [...(at.get(cell) ?? []), word]);
    return at;
  }, [openable]);

  const openDetail = useCallback(
    (word: RowWord, from?: HTMLElement | null) => {
      if (detailRef.current === null) {
        // One gesture in. The log stays exactly where it is: no snap, no scroll.
        resume.current =
          playingRef.current ||
          performance.now() - tookAt.current < RESUME_WINDOW_MS;
        grab();
        cancelSettle();
        startDriving();
        board.current?.setRest(false);
        opener.current = from ?? null;
      }
      setDetail(word);
    },
    [grab, cancelSettle, startDriving],
  );
  const closeDetail = useCallback(() => {
    if (detailRef.current !== null) setDetail(null);
  }, []);
  // One gesture out: the board goes back to the log's moment, and play goes on if it was on.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (detail !== null) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    lastCell.current = null;
    const b = board.current;
    b?.spotlight(null);
    b?.invalidate();
    b?.paint(pos.current, false);
    lit.current = -2;
    // Focus goes back to where it came from, or to the log: never stranded on a node that
    // has gone.
    (opener.current ?? logEl.current)?.focus({ preventScroll: true });
    opener.current = null;
    if (resume.current) play();
    else {
      stopDriving();
      settled();
    }
  }, [detail, play, stopDriving, settled]);

  /** A square's word: the across word first, the same square again for the down word. */
  const openAt = useCallback(
    (cell: number) => {
      const here = wordsAt.get(cell) ?? [];
      const across = here.find((w) => w.clue.direction === "across") ?? here[0];
      if (across === undefined) return;
      const other = here.find((w) => w !== across);
      const again =
        lastCell.current === cell &&
        detailRef.current !== null &&
        wordKey(detailRef.current.clue) === wordKey(across.clue);
      lastCell.current = cell;
      openDetail(again && other ? other : across);
    },
    [wordsAt, openDetail],
  );

  // ---- The board as a control -------------------------------------------------------------

  const press = useRef<{
    id: number;
    x: number;
    y: number;
    t: number;
    inPlay: boolean;
  } | null>(null);
  /** The click that follows a press made during play belongs to that press. */
  const spent = useRef(false);
  const boardProps = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      press.current = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        t: e.timeStamp,
        inPlay: playingRef.current,
      };
      spent.current = playingRef.current;
      // During play, the board is the screen: a press holds play for as long as it lasts.
      // The press keeps the pointer, so its release is seen wherever the finger ends up.
      if (playingRef.current) {
        held.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const p = press.current;
      if (p === null || p.id !== e.pointerId) return;
      press.current = null;
      if (!p.inPlay) return;
      held.current = false;
      const tap =
        e.timeStamp - p.t < TAP_MS &&
        Math.hypot(e.clientX - p.x, e.clientY - p.y) < TAP_PX;
      // A tap moves on: it ends the hold under the line, or jumps to the next pick's arrival.
      if (tap && playingRef.current)
        playhead.current = skipAhead(schedule, rows, playhead.current);
    },
    onPointerCancel: () => {
      press.current = null;
      held.current = false;
    },
    onLostPointerCapture: () => {
      held.current = false;
    },
    onClick: (e: React.MouseEvent<HTMLDivElement>) => {
      if (spent.current) {
        spent.current = false;
        return;
      }
      if (playingRef.current) return;
      // At rest or paused, the board is the index.
      const cell = board.current?.cellAt(e.clientX, e.clientY) ?? null;
      if (cell !== null) openAt(cell);
    },
    onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => {
      // A long press that is holding play must not raise the system's menu over it.
      if (held.current) e.preventDefault();
    },
  };

  // ---- The log as a control ---------------------------------------------------------------

  // The log takes one gesture (section 2.4). The browser scrolls a drag wherever it starts and
  // sends no click for it; a press is followed from down to up so that only a clear tap acts.
  const touch = useRef<{
    id: number;
    pointer: string;
    x: number;
    y: number;
    t: number;
    farthest: number;
  } | null>(null);
  /** The press the next click belongs to, or null when a click has no pointer behind it. */
  const released = useRef<Press | null>(null);
  const logProps = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      // A press on the log takes it over at once and pauses play.
      if (playingRef.current) pause();
      else grab();
      released.current = null;
      touch.current = {
        id: e.pointerId,
        pointer: e.pointerType,
        x: e.clientX,
        y: e.clientY,
        t: e.timeStamp,
        farthest: 0,
      };
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const s = touch.current;
      if (s === null || s.id !== e.pointerId) return;
      s.farthest = Math.max(
        s.farthest,
        Math.hypot(e.clientX - s.x, e.clientY - s.y),
      );
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const s = touch.current;
      touch.current = null;
      if (s === null || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      const travel = Math.hypot(dx, dy);
      released.current = {
        pointer: s.pointer,
        travel,
        farthest: Math.max(s.farthest, travel),
        ms: e.timeStamp - s.t,
      };
      if (s.pointer === "mouse") return;
      const far = Math.abs(dx) >= SWIPE_PX;
      const fast =
        Math.abs(dx) >= TAP_PX &&
        Math.abs(dx) / Math.max(1, e.timeStamp - s.t) >= SWIPE_PX_PER_MS;
      // A horizontal swipe steps between picks: leftward is on, rightward is back.
      if (Math.abs(dx) > Math.abs(dy) * 1.5 && (far || fast))
        step(dx < 0 ? 1 : -1, "travel");
    },
    onPointerCancel: () => {
      // The browser took the press as a scroll.
      touch.current = null;
      released.current = null;
    },
    onWheel: () => {
      if (playingRef.current) pause();
      else if (driven.current && detailRef.current === null) grab();
    },
    onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => {
      // A pointer leaves no focus on a row: the log is the one stop, so Space still plays and
      // Down and Up still move after a tap.
      if (e.button !== 0 || (e.target as Element).closest("button") === null)
        return;
      e.preventDefault();
      e.currentTarget.focus({ preventScroll: true });
    },
    onClick: (e: React.MouseEvent<HTMLDivElement>) => {
      const press = released.current;
      released.current = null;
      // A click with no pointer behind it (detail 0) is the keyboard or a screen reader, and
      // always acts. A pointer's acts only as a clear tap.
      if (e.detail !== 0 && press !== null && !isClearTap(press)) return;
      const target = e.target as Element;
      const rowEl = target.closest<HTMLElement>("[data-row]");
      if (rowEl === null || !e.currentTarget.contains(rowEl)) return;
      const i = Number(rowEl.dataset.row);
      const row = rows[i];
      if (row === undefined) return;
      // A sentence row or the end row: go to that moment. A tap travels there; the keyboard
      // and a screen reader land at once, like a key.
      if (row.kind !== "word") {
        if (e.detail === 0) jumpTo(i);
        else glideTo(i);
        return;
      }
      // A word row is one target: the control under the tap, or the word drawn nearest it.
      const buttons = [
        ...rowEl.querySelectorAll<HTMLButtonElement>("[data-word]"),
      ].filter((b) => !b.disabled);
      const hit = target.closest<HTMLButtonElement>("[data-word]");
      const near = wordAt(
        { x: e.clientX, y: e.clientY },
        buttons.map((b) => b.getBoundingClientRect()),
      );
      const button =
        hit !== null && buttons.includes(hit)
          ? hit
          : near === null
            ? undefined
            : buttons[near];
      const word = row.words[Number(button?.dataset.word)];
      if (button === undefined || word === undefined) return;
      // Closing the detail gives focus back to the control a keyboard or a screen reader
      // used, and to the log after a tap.
      openDetail(word, e.detail === 0 ? button : null);
    },
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (keysBusy(e)) return;
      const target = e.target as HTMLElement | null;
      const stage = logEl.current?.closest(".eg-stage");
      // Keys are ours when nothing else has them: focus on the page itself, or in the stage.
      if (
        target !== null &&
        target !== document.body &&
        !(stage?.contains(target) ?? false)
      )
        return;
      const onButton = target?.closest?.("button, a") != null;
      const open = detailRef.current;
      if (open !== null) {
        const i = openable.indexOf(open);
        if (e.key === "Escape") closeDetail();
        else if (e.key === "ArrowDown" || e.key === "j")
          setDetail(openable[(i + 1) % openable.length] ?? open);
        else if (e.key === "ArrowUp" || e.key === "k")
          setDetail(
            openable[(i - 1 + openable.length) % openable.length] ?? open,
          );
        else return;
        e.preventDefault();
        return;
      }
      if (e.key === " " && !onButton) {
        toggle();
        // The shortcut shows the button it triggers as pressed.
        const b = playButton.current;
        b?.setAttribute("data-pressed", "");
        window.setTimeout(() => b?.removeAttribute("data-pressed"), 150);
      }
      // Keyboard moves land at once.
      else if (e.key === "ArrowDown" || e.key === "j")
        jumpTo(Math.min(endRow, Math.max(0, now.current + 1)));
      else if (e.key === "ArrowUp" || e.key === "k")
        jumpTo(Math.max(0, now.current - 1));
      else if (e.key === "ArrowRight") step(1, "key");
      else if (e.key === "ArrowLeft") step(-1, "key");
      else if (e.key === "Enter" && !onButton) {
        // The word under the line, or the first word a pick under the line names.
        const row = rows[now.current];
        const word =
          row?.kind === "word"
            ? row.words[0]
            : row?.kind === "pick"
              ? openable.find((w) =>
                  row.pick.clues.some((c) => wordKey(c) === wordKey(w.clue)),
                )
              : undefined;
        if (word === undefined) return;
        openDetail(word);
      } else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [rows, openable, endRow, toggle, jumpTo, step, openDetail, closeDetail]);

  /** Hover, from a mouse and not during play, lights a row's squares. */
  const hover = (i: number) => ({
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType !== "mouse" || playingRef.current) return;
      if (detailRef.current === null && !driven.current) light(i);
    },
    onPointerLeave: (e: React.PointerEvent) => {
      if (e.pointerType !== "mouse" || playingRef.current) return;
      if (detailRef.current === null && !driven.current) settled();
    },
  });

  const previous = useHoldRepeat((how) => step(-1, how));
  const next = useHoldRepeat((how) => step(1, how));

  // Every row is reached by a screen reader, in order (section 3), and none is a tab stop: the
  // log is one, and Down, Up and Enter move through it. What a click on a row does is the log's
  // to decide (`logProps.onClick`), so no row or word handles its own.
  const renderRow = (row: LogRow, i: number) => {
    const time = clockDigits(row.t);
    const said = spoken[i];
    if (row.kind !== "word")
      return (
        <button
          key={row.kind === "end" ? "end" : `p${i}`}
          type="button"
          data-row={i}
          data-kind={row.kind}
          className="eg-row"
          tabIndex={-1}
          aria-label={said?.label}
          {...(row.kind === "pick" ? hover(i) : {})}
        >
          <span className="eg-row-time eg-digits">{time}</span>
          {row.kind === "end" ? (
            <span className="eg-caps">{Copy.endgame.log.finished}</span>
          ) : (
            <PickCaption pick={row.pick} people={people} as="span" />
          )}
          <span />
        </button>
      );
    return (
      <div
        key={`w${row.event}`}
        data-row={i}
        data-kind="word"
        className="eg-row"
        {...hover(i)}
      >
        <span className="eg-row-time eg-digits" aria-hidden>
          {time}
        </span>
        <span className="eg-row-words">
          {row.words.map((word, w) => (
            <button
              key={wordKey(word.clue)}
              type="button"
              data-word={w}
              className="eg-wordbtn"
              tabIndex={-1}
              disabled={word.cells.length === 0}
              // The first word speaks for the row: every clue in it, and it opens the first.
              aria-label={
                said?.kind !== "word"
                  ? undefined
                  : w === 0
                    ? said.label
                    : said.more[w - 1]?.label
              }
            >
              <span className="eg-word-tag eg-digits">
                {Copy.solve.clueTag(word.clue)}
              </span>
              <Chips word={word} people={people} />
            </button>
          ))}
        </span>
        <span />
      </div>
    );
  };

  const detailWord = detail;
  return (
    <EndgameStage
      cols={puzzle.cols}
      rows={puzzle.rows}
      bayLabel={Copy.endgame.log.name}
      boardProps={boardProps}
      board={
        <StageBoard
          ref={board}
          puzzle={puzzle}
          log={log}
          colorOf={colorOf}
          dots={dots}
          interactive
          label={Copy.endgame.board.moment({
            time: clockDigits(log.durationSeconds),
            placed: log.placed[log.count] ?? 0,
            total: playable,
          })}
        />
      }
    >
      <div className="sr-only" aria-live="polite" ref={liveEl} />
      <div
        className="eg-play"
        inert={detailWord !== null}
        style={detailWord !== null ? { visibility: "hidden" } : undefined}
      >
        <div className="eg-head">
          <button
            ref={playButton}
            type="button"
            className="eg-btn"
            data-kind="primary"
            data-shape="round"
            aria-label={
              playing ? Copy.endgame.play.pause : Copy.endgame.play.start
            }
            onClick={toggle}
          >
            {playing ? (
              <PauseIcon aria-hidden />
            ) : (
              <PlayIcon aria-hidden className="eg-play-glyph" />
            )}
          </button>
          <button
            type="button"
            className="eg-btn"
            data-kind="quiet"
            data-shape="round"
            aria-label={Copy.endgame.step.previous}
            {...previous}
          >
            <TrackPreviousIcon aria-hidden />
          </button>
          <button
            type="button"
            className="eg-btn"
            data-kind="quiet"
            data-shape="round"
            aria-label={Copy.endgame.step.next}
            {...next}
          >
            <TrackNextIcon aria-hidden />
          </button>
          <span className="eg-head-times">
            <span ref={clockEl} className="eg-head-clock eg-digits" />
            <span ref={leftEl} className="eg-head-left eg-digits" />
          </span>
          <span ref={countEl} className="eg-head-count eg-digits" />
        </div>
        <div className="eg-logwrap">
          <div
            ref={logEl}
            className="eg-log"
            role="group"
            aria-label={Copy.endgame.log.name}
            tabIndex={0}
            onScroll={onScroll}
            {...logProps}
          >
            <div className="eg-log-pad" aria-hidden />
            <div data-rows>{rows.map(renderRow)}</div>
            <div className="eg-log-pad" aria-hidden />
          </div>
        </div>
      </div>
      {detailWord !== null && (
        <WordDetail
          word={detailWord}
          clueText={words.get(wordKey(detailWord.clue))?.text ?? ""}
          log={log}
          people={people}
          picks={picksOfWord(picks, detailWord)}
          board={board}
          sweep
          backLabel={Copy.endgame.word.back}
          onClose={closeDetail}
        />
      )}
    </EndgameStage>
  );
}
