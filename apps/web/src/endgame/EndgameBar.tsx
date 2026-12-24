// The column's foot: one bar, as on iOS. The react circle leads at the foot's leading edge and
// the clue list's circle ends it; neither moves. Between them one capsule changes in place:
//
//   Paper   speed, previous, play, next
//   Story   play, and the word's tape
//
// The clue list's circle opens and closes the list, a page of the column (CluePage.tsx), as iOS's
// bar pill opens its list. While the list is up the circle is ink, as react's is while its fan is.
//
// The tape is one fine tick a keystroke in its typist's colour (filled for a right letter, light
// for a wrong one, short and grey for an erasure), cut into goes by the beat, under an ink
// playhead that reaches the end of the last bar. A drag scrubs it; the playhead stays under the
// pointer.
import { Copy } from "@crossy/copy/web";
import { ListBulletIcon } from "@radix-ui/react-icons";
import type { RefObject } from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ReactionTray } from "../reactions/ReactionTray";
import { STORY, TapeLayout } from "./wordStory";
import { useEngine, useFrame, useSnap } from "./playerContext";
import { useFrameState } from "../solveLayout/SolveFrame";
import { useRoomBits } from "./roomBits";
import { digits } from "./textParts";
import type { WordFold } from "./wordFold";

export function speedLabel(s: number): string {
  return Copy.endgame.play.speedValue({
    speed: s.toLocaleString("en", { maximumFractionDigits: 2 }),
  });
}

const PlayGlyph = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
    <path
      d="M6 3.8v12.4c0 .6.7 1 1.2.7l9.6-6.2c.5-.3.5-1 0-1.3L7.2 3.1C6.7 2.8 6 3.2 6 3.8Z"
      fill="currentColor"
    />
  </svg>
);
const PauseGlyph = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
    <rect x="5" y="3.5" width="3.6" height="13" rx="1.2" fill="currentColor" />
    <rect
      x="11.4"
      y="3.5"
      width="3.6"
      height="13"
      rx="1.2"
      fill="currentColor"
    />
  </svg>
);
const StepGlyph = ({ dir }: { dir: 1 | -1 }) => (
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
    <path
      d={dir > 0 ? "M7.5 4.5 13 10l-5.5 5.5" : "M12.5 4.5 7 10l5.5 5.5"}
      stroke="currentColor"
      strokeWidth="2"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
const FaceGlyph = () => (
  <svg viewBox="0 0 22 22" width="20" height="20" aria-hidden>
    <circle
      cx="11"
      cy="11"
      r="8.6"
      stroke="currentColor"
      strokeWidth="1.6"
      fill="none"
    />
    <circle cx="8.1" cy="9.2" r="1.15" fill="currentColor" />
    <circle cx="13.9" cy="9.2" r="1.15" fill="currentColor" />
    <path
      d="M7.6 12.9c.8 1.4 2 2.1 3.4 2.1s2.6-.7 3.4-2.1"
      stroke="currentColor"
      strokeWidth="1.5"
      fill="none"
      strokeLinecap="round"
    />
  </svg>
);

/** The speed: a tap steps up one, round to 0.5x after 2x. Quiet at 1x, full ink otherwise and
 * while a hold doubles it. Its slot is as wide as its widest step. */
function Speed() {
  const engine = useEngine();
  const snap = useSnap();
  const shown = snap.boosted ? Math.min(4, snap.speed * 2) : snap.speed;
  const quiet = !snap.boosted && snap.speed === 1;
  return (
    <button
      type="button"
      className="er-key er-speed eg-digits"
      data-quiet={quiet ? "" : undefined}
      aria-label={`${Copy.endgame.play.speed}, ${snap.boosted ? Copy.endgame.play.boosted({ speed: speedLabel(shown) }) : speedLabel(shown)}`}
      onClick={() => engine.cycleSpeed(1)}
    >
      <span>{speedLabel(shown)}</span>
    </button>
  );
}

/** Previous and next moment: a tap steps, a hold repeats (400 ms, then every 240). */
function StepKey({ dir }: { dir: 1 | -1 }) {
  const engine = useEngine();
  const timer = useRef(0);
  const start = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    engine.step(dir, true);
    const again = (wait: number) => {
      timer.current = window.setTimeout(() => {
        engine.step(dir, true);
        again(240);
      }, wait);
    };
    again(400);
  };
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      className="er-key"
      aria-label={dir > 0 ? Copy.endgame.step.next : Copy.endgame.step.previous}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      // The keyboard and a screen reader click with no pointer behind it; a pointer has
      // stepped on its press already.
      onClick={(e) => {
        if (e.detail === 0) engine.step(dir, true);
      }}
    >
      <StepGlyph dir={dir} />
    </button>
  );
}

function PlayKey() {
  const engine = useEngine();
  const snap = useSnap();
  const story = snap.storyKey !== null;
  const playing = story ? snap.storyRunning : snap.playing;
  const labelText = story
    ? playing
      ? Copy.endgame.word.pauseReplay
      : Copy.endgame.word.resumeReplay
    : playing
      ? Copy.endgame.play.pause
      : Copy.endgame.play.start;
  return (
    <button
      type="button"
      className="er-key er-play"
      aria-label={labelText}
      onClick={() => engine.toggle()}
    >
      {playing ? <PauseGlyph /> : <PlayGlyph />}
    </button>
  );
}

function ReactKey() {
  const engine = useEngine();
  const snap = useSnap();
  const { options } = useRoomBits();
  const open = snap.fan !== null && snap.fan.from === "transport";
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) engine.closeFan();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [open, engine]);
  return (
    <div ref={wrap} className="er-reactwrap">
      <button
        type="button"
        className="er-react"
        aria-label={Copy.room.reactions.tray}
        aria-expanded={open}
        data-open={open ? "" : undefined}
        onClick={() => (open ? engine.closeFan() : engine.openFan("transport"))}
      >
        <FaceGlyph />
      </button>
      {open && (
        <div className="er-trayfloat">
          <ReactionTray
            options={options}
            onReact={(emoji) => engine.react(emoji)}
            hold={{
              first: (emoji) => engine.react(emoji),
              again: (emoji, cell, count) =>
                engine.reactAgain(emoji, cell, count),
            }}
          />
        </div>
      )}
    </div>
  );
}

/** The clue list: every clue, as a page of the column, where a chosen clue opens its word. */
function CluesKey({
  open,
  button,
  onToggle,
}: {
  open: boolean;
  button: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
}) {
  const frame = useFrameState();
  // The list stands beside the board already (EndgameSide).
  if (frame !== null && frame.solved.spare !== null && !frame.hidden)
    return null;
  return (
    <button
      ref={button}
      type="button"
      className="er-clues"
      aria-label={Copy.solve.clueList.show}
      aria-expanded={open}
      aria-controls={open ? "ec-cluepage" : undefined}
      data-open={open ? "" : undefined}
      onClick={onToggle}
    >
      <ListBulletIcon width={18} height={18} aria-hidden />
    </button>
  );
}

/** The room's play key while the open word is up on a TV (wordFold.ts): it plays the room on,
 * which takes the word down, so it always reads as play. */
function FoldPlayKey({ fold }: { fold: WordFold }) {
  return (
    <button
      type="button"
      className="er-key er-play"
      aria-label={Copy.endgame.play.start}
      onClick={() => fold.play()}
    >
      <PlayGlyph />
    </button>
  );
}

export function EndgameBar({
  cluesOpen,
  cluesKey,
  onClues,
  fold = null,
}: {
  cluesOpen: boolean;
  cluesKey: RefObject<HTMLButtonElement | null>;
  onClues: () => void;
  /** The open word is up on a TV: the bar is the room's transport alone. */
  fold?: WordFold | null;
}) {
  const snap = useSnap();
  const story = snap.storyKey !== null;
  if (fold !== null)
    return (
      <div className="er-bar" data-fold="">
        <div className="er-transport">
          <div key="fold" className="er-face" data-face="fold">
            <FoldPlayKey fold={fold} />
          </div>
        </div>
      </div>
    );
  return (
    <div className="er-bar" data-story={story ? "" : undefined}>
      <ReactKey />
      <div className="er-transport">
        {story ? (
          <div key="story" className="er-face" data-face="story">
            <PlayKey />
            <Tape />
          </div>
        ) : (
          <div key="paper" className="er-face" data-face="paper">
            <Speed />
            <span className="er-rule" aria-hidden />
            <StepKey dir={-1} />
            <PlayKey />
            <StepKey dir={1} />
          </div>
        )}
      </div>
      <CluesKey open={cluesOpen} button={cluesKey} onToggle={onClues} />
    </div>
  );
}

const TAPE_H = 42;
const BAR = 16;

/** Story's tape. Drawn once per change of word, width or step; the playhead moves per frame. */
function Tape() {
  const engine = useEngine();
  const snap = useSnap();
  const parts = engine.story?.parts ?? null;
  const box = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLSpanElement>(null);
  const thumb = useRef<number | undefined>(undefined);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const pad = 6;
  const tape = useMemo(
    () =>
      parts && width > 0
        ? new TapeLayout(parts.story, width - pad * 2, parts.clock.beatRatio)
        : null,
    [parts, width],
  );
  useFrame((f) => {
    if (!tape || !head.current) return;
    const x = snap.storyRunning
      ? tape.x(f.head)
      : tape.head({
          position: f.step,
          rest: true,
          held: snap.storyHeld !== null,
          thumb: thumb.current,
        });
    head.current.style.transform = `translateX(${(pad + x).toFixed(2)}px)`;
  });
  const scrubAt = (clientX: number) => {
    const el = box.current;
    if (!el || !tape) return;
    const x = clientX - el.getBoundingClientRect().left - pad;
    thumb.current = Math.min(tape.width, Math.max(0, x));
    engine.storyScrub(tape.stepAt(thumb.current));
  };
  const step = snap.storyStep;
  const count = parts?.count ?? 0;
  const lastTime =
    parts && step > 0 ? (parts.story.keys[step - 1]?.atSeconds ?? 0) : 0;
  const live = snap.storyRunning || step < count;
  const base = (TAPE_H + BAR) / 2;
  return (
    <div
      ref={box}
      className="er-tape"
      role="slider"
      tabIndex={0}
      aria-label={Copy.endgame.word.scrub}
      aria-valuemin={0}
      aria-valuemax={count}
      aria-valuenow={step}
      aria-valuetext={
        step === 0
          ? Copy.endgame.word.scrubStart
          : Copy.endgame.word.scrubValue({
              landed: step,
              total: count,
              time: digits(lastTime),
            })
      }
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        scrubAt(e.clientX);
      }}
      onPointerMove={(e) => {
        if (thumb.current !== undefined) scrubAt(e.clientX);
      }}
      onPointerUp={() => (thumb.current = undefined)}
      onPointerCancel={() => (thumb.current = undefined)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") engine.storyScrub(step + 1);
        else if (e.key === "ArrowLeft") engine.storyScrub(step - 1);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {tape && parts && (
        <svg
          className="er-tape-ticks"
          width={width}
          height={TAPE_H}
          aria-hidden
        >
          {tape.ticks.map((t, i) => {
            const e = parts.story.keys[i];
            if (!e) return null;
            const colour = engine.people.colorOf(e.userId);
            const erase = e.value === null;
            const h = erase ? BAR * 0.34 : BAR;
            const strength = live && i >= step ? STORY.tapeAhead : 1;
            return (
              <rect
                key={i}
                x={pad + t.x}
                y={base - h}
                width={t.width}
                height={h}
                rx={Math.min(1.5, t.width / 2)}
                fill={erase ? "var(--color-text-muted)" : colour}
                opacity={strength * (erase ? 0.55 : e.correct ? 1 : 0.38)}
              />
            );
          })}
        </svg>
      )}
      <span ref={head} className="er-tape-head" aria-hidden />
    </div>
  );
}
