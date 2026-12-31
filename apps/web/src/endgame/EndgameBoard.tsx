// The board: the room's own endgame board (StageBoard.tsx) painted from the
// controller's frame, under the room's own sticker layer and the room's own reaction ring.
//
//   a tap         opens a word by the board-tap rule, play running or not; play pauses and
//                 resumes when the word closes (iOS, ENDGAME-SURFACE.md 2.4). It never skips.
//   a still press from PRESS_AFTER: during play, twice the speed until it lifts; at rest (or a
//                 right click), the room's reaction ring on that square, the landing ring round it.
//                 A still touch lifted between the tap's window and PRESS_AFTER does nothing.
//
// Hover shows what a click will do, play running or not: the word a click would open wears a
// light outline, and the band names it. The keyboard gets the same: with the board focused, the arrows move a focus
// square and Enter opens what its preview shows. Pointer and keys ask the engine's one rule
// (`actionAt`), so a preview cannot disagree with the click.
import { Copy } from "@crossy/copy/web";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EndingRest } from "../art/ending/EndingBoard";
import { useEnding, useEndingUp } from "../art/ending/EndingProvider";
import { StageBoard } from "./StageBoard";
import type { StageBoardApi } from "./StageBoard";
import { ReactionStickers } from "../reactions/ReactionStickers";
import { ReactionHud } from "../reactions/ReactionHud";
import { hudHold } from "../reactions/useReactions";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { useReplayReactions } from "./useReplayReactions";
import { clockDigits } from "./sentences";
import { focusStart, moveFocus } from "./boardFocus";
import { useEngine, useFrame, useSnap } from "./playerContext";
import { useRoomBits } from "./roomBits";
import { useLight } from "./personalities/usePersonalities";
import { GlazedRest, useRestGlaze } from "./titles/GlazedRest";

const HOLD_AFTER = 250;
const PRESS_AFTER = 350;
const TRAVEL = 10;

/** A straight run of squares as a box in percent of the board. */
function boxOf(cells: readonly number[], cols: number, rows: number) {
  let c0 = Infinity;
  let c1 = -Infinity;
  let r0 = Infinity;
  let r1 = -Infinity;
  for (const cell of cells) {
    const c = cell % cols;
    const r = Math.floor(cell / cols);
    c0 = Math.min(c0, c);
    c1 = Math.max(c1, c);
    r0 = Math.min(r0, r);
    r1 = Math.max(r1, r);
  }
  return {
    left: `${(c0 / cols) * 100}%`,
    top: `${(r0 / rows) * 100}%`,
    width: `${((c1 - c0 + 1) / cols) * 100}%`,
    height: `${((r1 - r0 + 1) / rows) * 100}%`,
  };
}

export function EndgameBoard({
  cursor,
  letters,
  covered,
}: {
  cursor: number | null;
  /** The finished board's letters, for what the puzzle ends with (art/ending/). */
  letters: ReadonlyMap<number, string>;
  /** The finish is drawing over the board, which has nothing past its edge for that long. */
  covered: boolean;
}) {
  const engine = useEngine();
  const snap = useSnap();
  const { reactions, options } = useRoomBits();
  const glaze = useRestGlaze();
  const api = useRef<StageBoardApi>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const painted = useRef({
    story: "",
    index: -1,
    spot: "",
    rest: false,
    instant: false,
    label: "",
  });
  const { puzzle } = engine.room;

  // The keyboard's focus square: it starts where the solve's cursor stood, and shows once a key
  // asks for it, never on a click.
  const [focus, setFocus] = useState(() => focusStart(puzzle, cursor));
  const [keyed, setKeyed] = useState(false);
  const [focused, setFocused] = useState(false);
  const pointerOn = useRef(false);
  /** The mount's own focus, which must not show the square. */
  const quiet = useRef(false);
  /** The board holds that quiet focus still: its keys go to the room, so the arrows step the
   * moments until the person clicks the board or tabs into it (useEndgameKeys.ts). */
  const [quietFocus, setQuietFocus] = useState(false);

  useEffect(() => {
    // A live finish unmounts the grid that had focus; the board takes it, so the keyboard keeps
    // its place. Only from nowhere: never from a control the person chose.
    const el = wrap.current;
    if (
      el &&
      (document.activeElement === null ||
        document.activeElement === document.body)
    ) {
      quiet.current = true;
      el.focus({ preventScroll: true });
      quiet.current = false;
      if (document.activeElement === el) setQuietFocus(true);
    }
  }, []);

  useFrame((f, e) => {
    const b = api.current;
    if (!b) return;
    const st = e.story;
    const mode = st
      ? `story:${st.parts.word.number}${st.parts.word.direction}`
      : "play";
    if (mode !== painted.current.story) {
      b.invalidate();
      e.invalidateStoryPaint();
      painted.current.story = mode;
    }
    if (st) {
      b.paint(e.log.count, false);
      e.storyBoard(
        (cell, ev) => b.set(cell, ev),
        (cell, user) => b.flash(cell, user),
        f.step,
      );
      painted.current.index = -1;
    } else {
      b.paint(f.pos, f.forward);
      // A moment's squares put right again while it is told trace back in, in the hand that
      // put each back (ENDGAME-SURFACE.md 2.8).
      const index = e.log.indexAt(f.pos);
      const from = painted.current.index;
      if (f.forward && from >= 0 && index > from && index - from <= 4) {
        const traces = e.traces();
        for (let k = from; k < index; k++)
          if (traces.has(k)) {
            const ev = e.log.events[k]!;
            b.flash(ev.cell, ev.userId);
          }
      }
      painted.current.index = index;
    }
    const spot = e.spotlight(f);
    const key =
      spot.cells === null
        ? ""
        : `${spot.strong ? "s" : "w"}${spot.veil ? "v" : ""}${spot.cells.join(",")}`;
    if (key !== painted.current.spot) {
      b.spotlight(spot.cells, spot.strong, spot.veil);
      painted.current.spot = key;
    }
    const rest = e.atRestOnFinish();
    if (rest !== painted.current.rest) {
      b.setRest(rest);
      painted.current.rest = rest;
    }
    if (f.instant !== painted.current.instant) {
      b.setInstant(f.instant);
      painted.current.instant = f.instant;
    }
    const label = Copy.endgame.board.moment({
      time: clockDigits(f.clock),
      placed: f.placed,
      total: puzzle.cols * puzzle.rows - puzzle.blocks.size,
    });
    if (label !== painted.current.label) {
      b.setLabel(label);
      painted.current.label = label;
    }
  });

  const press = useRef<{
    id: number;
    x: number;
    y: number;
    cell: number | null;
    t: number;
    held: boolean;
    pressed: boolean;
    timer: number;
  } | null>(null);

  const cellAt = (x: number, y: number) => api.current?.cellAt(x, y) ?? null;

  const onPointerDown = (ev: React.PointerEvent) => {
    if (ev.button !== 0) return;
    setKeyed(false);
    setQuietFocus(false);
    const cell = cellAt(ev.clientX, ev.clientY);
    const p = {
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
      cell,
      t: performance.now(),
      held: false,
      pressed: false,
      timer: 0,
    };
    // Past the tap's window a still press waits until PRESS_AFTER, so no touch reads as both a
    // tap and a press: then it plays at twice the speed while something plays, else opens the
    // reaction ring.
    p.timer = window.setTimeout(() => {
      if (engine.playingAnything()) {
        p.held = true;
        engine.boost(true);
      } else if (cell !== null && engine.canPress() && !engine.story) {
        p.pressed = true;
        engine.openFan("press", cell, p.x, p.y);
      }
    }, PRESS_AFTER);
    press.current = p;
  };

  const end = (ev: React.PointerEvent, cancel: boolean) => {
    const p = press.current;
    if (!p || p.id !== ev.pointerId) return;
    window.clearTimeout(p.timer);
    press.current = null;
    if (p.held) {
      engine.boost(false);
      return;
    }
    if (p.pressed || cancel) return;
    const quick = performance.now() - p.t < HOLD_AFTER + 40;
    const still = Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < TRAVEL;
    if (!quick || !still) return;
    if (snap.fan) {
      engine.closeFan();
      return;
    }
    if (p.cell !== null) {
      setFocus(p.cell);
      engine.tapSquare(p.cell);
    }
  };

  const onPointerMove = (ev: React.PointerEvent) => {
    const p = press.current;
    if (p && p.id === ev.pointerId && !p.pressed) {
      if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) >= TRAVEL) {
        window.clearTimeout(p.timer);
        if (p.held) engine.boost(false);
        press.current = null;
      }
    }
    if (ev.pointerType === "mouse") {
      pointerOn.current = true;
      engine.point(cellAt(ev.clientX, ev.clientY));
    }
  };

  const onPointerLeave = () => {
    pointerOn.current = false;
    engine.point(keyed && focused ? focus : null);
  };

  const onKeyDown = (ev: React.KeyboardEvent) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key.startsWith("Arrow")) {
      ev.preventDefault();
      const next = keyed ? moveFocus(puzzle, focus, ev.key) : focus;
      setKeyed(true);
      setFocus(next);
      engine.point(next);
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      // The first Enter shows the preview; the next opens what it shows.
      if (!keyed) {
        setKeyed(true);
        engine.point(focus);
      } else engine.tapSquare(focus);
    } else if (ev.key === " ") {
      ev.preventDefault();
      engine.toggle();
    }
  };

  // Keep the preview on the focus square once the state under it changes (a word opened, play
  // stopped), unless the pointer is on the board.
  useEffect(() => {
    if (keyed && focused && !pointerOn.current) engine.point(focus);
  }, [engine, keyed, focused, focus]);

  useEffect(() => () => window.clearTimeout(press.current?.timer), []);

  const onContextMenu = (ev: React.MouseEvent) => {
    const cell = cellAt(ev.clientX, ev.clientY);
    if (cell === null || !engine.canPress() || engine.story) return;
    ev.preventDefault();
    engine.openFan("press", cell, ev.clientX, ev.clientY);
  };

  // One person's squares, lit from their row or from their place round the board, while it rests on
  // the finish. A place pressed at any other moment brings the board there, and leaving puts it back.
  const { light: person, chair, release } = useLight();
  const resting = snap.atRestOnFinish;
  const light = resting ? person : null;
  useEffect(() => {
    if (chair === null || engine.atRestOnFinish()) return;
    if (engine.story) engine.closeWord();
    engine.browse(engine.rows.length - 1, false);
  }, [chair, engine]);
  useEffect(() => {
    if (!resting) release();
  }, [resting, release]);
  useLayoutEffect(() => {
    api.current?.light(light?.cells ?? null, light?.color);
  }, [light, engine]);
  // An ending asked for again plays over the finish, and nobody's squares are lit under it.
  const { again } = useEnding();
  useEffect(() => {
    if (!again) return;
    release();
    if (engine.story) engine.closeWord();
    if (!engine.atRestOnFinish()) engine.browse(engine.rows.length - 1, false);
  }, [again, engine, release]);

  const aside = covered || !resting || light !== null;
  const ended = useEndingUp(aside);

  const colorOf = useMemo(
    () => (id: string | null) => engine.people.colorOf(id),
    // The people change with the theme; the controller keeps them.
    [engine, engine.people],
  );

  // The room's recorded reactions, played back at their moments (D34). Reduced motion draws none;
  // the log marks their rows instead.
  const systemReduced = useReducedMotion();
  const reduced = engine.reducedOverride ?? systemReduced;
  const replay = useReplayReactions(engine, reduced);

  // The room's `/` ring, while open, lands where its own anchor says.
  const hud = reactions.hudOpen ? reactions.hudCell : null;
  // The finished board takes the finish spam (PROTOCOL.md §9): a tap on a reaction sends one, a
  // hold streams more and more. The ring's and the press fan's first frame close them as a tap
  // does, and the rest of the hold lands on the same square. The room is always complete here.
  const finished = useMemo(() => ({ ...reactions, spam: true }), [reactions]);
  const ring = hud ?? snap.ring;
  const pressFan =
    snap.fan !== null && snap.fan.from === "press" ? snap.fan.cell : null;
  const preview = snap.previewCells;
  const showFocus = keyed && focused;

  return (
    <div
      ref={wrap}
      className="board-wrap relative outline-none er-board"
      tabIndex={0}
      aria-label={Copy.completion.grid.focus}
      data-playing={snap.playing ? "" : undefined}
      onPointerDown={onPointerDown}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      data-quiet-focus={quietFocus ? "" : undefined}
      onFocus={(e) => {
        setFocused(true);
        if (!quiet.current) setQuietFocus(false);
        // Tabbed in: show where the keyboard stands at once.
        if (!quiet.current && e.currentTarget.matches(":focus-visible")) {
          setKeyed(true);
          engine.point(focus);
        }
      }}
      onBlur={() => {
        setFocused(false);
        setQuietFocus(false);
        if (!pointerOn.current) engine.point(null);
      }}
    >
      <StageBoard
        ref={api}
        puzzle={puzzle}
        log={engine.log}
        colorOf={colorOf}
        dots={engine.dots}
        interactive
        label=""
      />
      {/* The earned squares stay glazed on the finished board, and only there: play, a step
          or a word's view shows the board as it stood. */}
      {snap.atRestOnFinish && !ended && (
        <GlazedRest puzzle={puzzle} glaze={glaze} light={light} />
      )}
      {/* What the puzzle ends with is there in place of all of that while the board rests on the finish. */}
      <EndingRest puzzle={puzzle} letters={letters} aside={aside} />
      {preview !== null && (
        <span
          className="er-preview"
          aria-hidden
          style={boxOf(preview, puzzle.cols, puzzle.rows)}
        />
      )}
      {showFocus && (
        <span
          className="er-focus"
          aria-hidden
          style={boxOf([focus], puzzle.cols, puzzle.rows)}
        />
      )}
      {/* The replay's stickers under the room's own: the room is live over its own play. */}
      <ReactionStickers
        cols={puzzle.cols}
        rows={puzzle.rows}
        blocks={puzzle.blocks}
        reactions={replay.entries}
        counts
        reduced={reduced}
        style={{
          ["--sticker-life" as string]: `${Math.round(replay.lifeMs)}ms`,
        }}
      />
      <ReactionStickers
        cols={puzzle.cols}
        rows={puzzle.rows}
        blocks={puzzle.blocks}
        reactions={reactions.entries}
        bursts={reactions.bursts}
        reduced={reduced}
      />
      {ring !== null && (
        <span
          className="er-ring"
          aria-hidden
          style={boxOf([ring], puzzle.cols, puzzle.rows)}
        />
      )}
      {hud !== null && (
        <ReactionHud
          cols={puzzle.cols}
          rows={puzzle.rows}
          cell={hud}
          options={options}
          onReact={reactions.sendFromHud}
          hold={hudHold(finished)}
        />
      )}
      {pressFan !== null && hud === null && (
        <ReactionHud
          cols={puzzle.cols}
          rows={puzzle.rows}
          cell={pressFan}
          options={options}
          onReact={(emoji) => engine.react(emoji, pressFan)}
          hold={{
            first: (emoji) => engine.react(emoji, pressFan),
            again: (emoji, cell, count) =>
              engine.reactAgain(emoji, cell, count),
          }}
        />
      )}
    </div>
  );
}
