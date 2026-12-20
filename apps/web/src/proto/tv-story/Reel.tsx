// PROTOTYPE (tv-story): throwaway, imported by nothing in production.
//
// Reel: Story laid along time, under the board. The board stays in the middle and Lifted is
// untouched; the caption block under it carries the clue as the subtitle, then the goes as frames
// left to right like a contact sheet (time, the word as that go left it, who), the playing frame
// held in the left third, and the tape across the whole screen as their axis. The word's name,
// who sent it up, the times and the counts sit in the right column where the replay's clock was.
// The cast key is a roll down the left, under the room's name.
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import { clockDigits } from "../../endgame/sentences";
import { Logo } from "../../ui/primitives";
import { Board, fit, place } from "./Board";
import type { Box } from "./Board";
import type { StageProps, WordView } from "./model";
import { CastKey, Clue, RowSquares, Tape, rowState } from "./parts";

export function Reel(p: StageProps) {
  const b = fit(p.puzzle.cols, p.puzzle.rows, { w: 40, h: 40 });
  const box: Box = { x: 60 - b.w / 2, y: 2.5, ...b };
  const w = p.word;
  const up = w !== null && w.moment !== null;
  return (
    <>
      <div className="ps-left" style={place({ x: 3.5, y: 2.5, w: 31, h: 60 })}>
        <div className="ps-head">
          <span className="tv-mark">
            <Logo size={p.unit * 3.4} withName={false} />
          </span>
          <h1 className="tv-title" data-size="small">
            {p.title}
          </h1>
        </div>
        <CastKey
          members={p.members}
          lit={w !== null ? w.people : p.replay.lit}
          now={w?.now ?? null}
          form="column"
        />
      </div>

      <Board p={p} box={box} />

      <div
        className="ps-right ps-fade"
        data-off={up || undefined}
        style={place({ x: 84, y: 2.5, w: 32.5, h: 40 })}
      >
        <div className="tv-clock">{p.replay.clock}</div>
        {p.replay.paused && (
          <div className="tv-paused">{Copy.party.screening.paused}</div>
        )}
        {p.replay.mover !== null && (
          <div className="ps-line">{p.replay.mover}</div>
        )}
      </div>
      {p.replay.subtitle !== null && (
        <p
          className="ps-subtitle ps-fade"
          data-off={up || undefined}
          style={place({ x: 12, y: 45.5, w: 96, h: 12 })}
        >
          {p.replay.subtitle}
        </p>
      )}

      {w !== null && (
        <>
          <div
            className="ps-right ps-fade"
            data-off={!up || undefined}
            data-late
            style={place({ x: 84, y: 2.5, w: 32.5, h: 40 })}
          >
            <span className="ps-label">{w.label}</span>
            <span className="ps-by">{w.shownBy}</span>
            <div className="ps-right-facts">
              {w.times.map((t, i) => (
                <p key={i} className="ps-times">
                  {t}
                </p>
              ))}
              {w.counts.split(" · ").map((c, i) => (
                <p key={`c${i}`} className="ps-counts">
                  {c}
                </p>
              ))}
            </div>
          </div>
          <section
            className="ps-fade"
            data-off={!up || undefined}
            data-late
            aria-label={w.label}
          >
            <Clue
              w={w}
              size={2.8}
              lines={2}
              style={{
                ...place({ x: 10, y: 44.2, w: 100, h: 7 }),
                textAlign: "center",
                textWrap: "balance",
              }}
            />
            <Frames w={w} box={{ x: 3.5, y: 51.4, w: 113, h: 11.4 }} />
            <Tape
              w={w}
              width={113}
              style={place({ x: 3.5, y: 64.2, w: 113, h: 1.6 })}
            />
          </section>
        </>
      )}
    </>
  );
}

/** The goes as frames along the screen; the playing one held in the left third once the reel is
 * longer than the screen. */
function Frames({ w, box }: { w: WordView; box: Box }) {
  const strip = useRef<HTMLOListElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const n = w.screening.cells.length;
  const side = n <= 8 ? 3.75 : Math.max(2.6, 30 / n);
  const target = w.moment?.held
    ? w.parts.rows.length - 1
    : (w.moment?.row ?? 0);
  useLayoutEffect(() => {
    const s = strip.current;
    const f = frame.current;
    if (s === null || f === null) return;
    const over = s.scrollWidth - f.clientWidth;
    if (over <= 0) return setX(0);
    const el = s.children[target] as HTMLElement | undefined;
    if (el === undefined) return;
    const want = el.offsetLeft + el.offsetWidth / 2 - f.clientWidth / 3;
    setX(Math.max(0, Math.min(over, want)));
  }, [target, w.parts]);
  return (
    <div
      ref={frame}
      className="ps-frames"
      data-left={x > 0 || undefined}
      style={place(box)}
    >
      <ol
        ref={strip}
        aria-label={Copy.endgame.word.history}
        style={{ transform: `translateX(${-x}px)` }}
      >
        {w.parts.rows.map((r, i) => {
          const merged = r.goTo - r.goFrom > 1;
          return (
            <li
              key={r.id}
              className="ps-frame"
              data-state={rowState(w, i)}
              style={{ "--who": w.colorOf(r.userId) } as CSSProperties}
            >
              <span className="ps-row-time">
                {merged
                  ? Copy.endgame.word.span({
                      first: clockDigits(r.at),
                      last: clockDigits(r.last),
                    })
                  : clockDigits(r.at)}
              </span>
              <RowSquares
                marks={r.marks}
                side={side}
                by={r.userId}
                colorOf={w.colorOf}
              />
              <span className="ps-row-who">
                <i className="ps-dot" />
                <span className="ps-row-name">{w.nameOf(r.userId)}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
