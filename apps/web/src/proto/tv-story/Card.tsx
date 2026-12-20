// PROTOTYPE (tv-story): throwaway, imported by nothing in production.
//
// Card: the word leaves the board. The screening stands as it does today (board in the middle, the
// subtitle under it); when a word goes up the board goes almost dark and the word flies out of its
// squares into a card that rises over it, set across whatever its direction, with Story under it:
// the clue, the times and counts, the tape, the rows. Closing flies it home. The cast key is a roll
// in the right column, under the clock, the one thing the card never covers.
import { Copy } from "@crossy/copy/web";
import { Logo } from "../../ui/primitives";
import { Board, fit, place } from "./Board";
import type { Box } from "./Board";
import type { StageProps } from "./model";
import { CastKey, Clue, Counts, GoList, Tape, Times } from "./parts";

const CARD: Box = { x: 3.5, y: 3, w: 83, h: 61.5 };
const PAD = 3;
const HEAD = 4.4;
const GAP = 1.6;

export function Card(p: StageProps) {
  const b = fit(p.puzzle.cols, p.puzzle.rows, { w: 50, h: 50 });
  const box: Box = { x: 60 - b.w / 2 - 4, y: 4, ...b };
  const w = p.word;
  const up = w !== null && w.moment !== null;
  const n = w?.screening.cells.length ?? 1;
  const inner = CARD.w - 2 * PAD;
  const size = Math.min(6, inner / n);
  const slot = { x: CARD.x + PAD, y: CARD.y + PAD + HEAD + GAP };
  const free = inner - 1.4 - 7 - 3 - 19;
  const stacked = free / n < 3;
  const side = stacked
    ? Math.min(4.2, (inner - 8.5) / n)
    : Math.min(4.2, free / n);
  const target = () => ({
    x: slot.x - box.x,
    y: slot.y - box.y,
    size,
    across: true,
  });
  return (
    <>
      <div
        className="ps-head ps-fade"
        data-dim={up || undefined}
        style={place({ x: 3.5, y: 2.5, w: 26, h: 4 })}
      >
        <span className="tv-mark">
          <Logo size={p.unit * 3.4} withName={false} />
        </span>
        <h1 className="tv-title" data-size="small">
          {p.title}
        </h1>
      </div>

      <Board p={p} box={box} veil={0.9} target={target} layer="base" />
      {p.replay.subtitle !== null && (
        <p
          className="ps-subtitle ps-fade"
          data-off={up || undefined}
          style={place({ x: box.x - 8, y: 56.5, w: box.w + 16, h: 9 })}
        >
          {p.replay.subtitle}
        </p>
      )}

      <div
        className="ps-right"
        style={place({ x: 89, y: 2.5, w: 27.5, h: 62 })}
      >
        <div className="ps-fade" data-dim={up || undefined}>
          <div className="tv-clock">{p.replay.clock}</div>
          {p.replay.paused && (
            <div className="tv-paused">{Copy.party.screening.paused}</div>
          )}
          {p.replay.mover !== null && (
            <div className="ps-line">{p.replay.mover}</div>
          )}
        </div>
        <CastKey
          members={p.members}
          lit={w !== null ? w.people : p.replay.lit}
          now={w?.now ?? null}
          form="column"
          style={{ marginTop: "calc(var(--u) * 4)", alignSelf: "stretch" }}
        />
      </div>

      {w !== null && (
        <section
          className="ps-card"
          data-off={!up || undefined}
          style={place(CARD)}
          aria-label={w.label}
        >
          <header className="ps-wordhead" data-inline>
            <span className="ps-label">{w.label}</span>
            <span className="ps-by">{w.shownBy}</span>
          </header>
          {/* The word lands here: Lift flies it into this slot. */}
          <div style={{ height: `calc(var(--u) * ${size})`, flex: "none" }} />
          <Clue w={w} size={3} lines={3} />
          <Times w={w} />
          <Tape w={w} width={inner} />
          <GoList
            w={w}
            side={side}
            stacked={stacked}
            style={{ flex: "1 1 0", minHeight: 0 }}
          />
          <Counts w={w} />
        </section>
      )}
      {w !== null && (
        <Board
          p={p}
          box={box}
          target={target}
          layer="word"
          className="ps-over"
        />
      )}
    </>
  );
}
