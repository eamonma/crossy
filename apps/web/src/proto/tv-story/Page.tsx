// PROTOTYPE (tv-story): throwaway, imported by nothing in production.
//
// Page: Story's own page, upright beside the board. The board moves to the left and stays the lamp;
// the right column is the screening's side (clock, who moved it, the subtitle) until a word goes
// up, when it turns into Story: the word's name, the clue as title, the times, the tape, the rows
// with the playing one marked, the counts. The cast key is one line across the foot of the screen.
import { Copy } from "@crossy/copy/web";
import { Logo } from "../../ui/primitives";
import { Board, fit, place } from "./Board";
import type { Box } from "./Board";
import type { StageProps } from "./model";
import { CastKey, Clue, Counts, GoList, Tape, Times } from "./parts";

const COL: Box = { x: 58.5, y: 2.5, w: 58, h: 55 };

export function Page(p: StageProps) {
  const b = fit(p.puzzle.cols, p.puzzle.rows, { w: 50, h: 50 });
  const box: Box = { x: 3.5, y: 7.5, ...b };
  const w = p.word;
  const up = w !== null && w.moment !== null;
  const n = w?.screening.cells.length ?? 1;
  // The bar's inset, a time column of 7, two gaps and a name as long as Bartholomew: the squares
  // get the rest, and the name drops under them when they would go below 3 units.
  const free = COL.w - 1.4 - 7 - 3 - 19;
  const stacked = free / n < 3;
  const side = stacked
    ? Math.min(4.2, (COL.w - 8.5) / n)
    : Math.min(4.2, free / n);
  return (
    <>
      <div className="ps-head" style={place({ x: 3.5, y: 2.5, w: 50, h: 4 })}>
        <span className="tv-mark">
          <Logo size={p.unit * 3.4} withName={false} />
        </span>
        <h1 className="tv-title" data-size="small">
          {p.title}
        </h1>
      </div>
      <Board p={p} box={box} />

      <div
        className="ps-col ps-fade"
        data-off={up || undefined}
        style={place(COL)}
      >
        <div>
          <div className="tv-clock">{p.replay.clock}</div>
          {p.replay.paused && (
            <div className="tv-paused">{Copy.party.screening.paused}</div>
          )}
          {p.replay.mover !== null && (
            <div className="ps-line">{p.replay.mover}</div>
          )}
        </div>
        {p.replay.subtitle !== null && (
          <p className="ps-subtitle" data-align="start">
            {p.replay.subtitle}
          </p>
        )}
      </div>

      {w !== null && (
        <section
          className="ps-col ps-page ps-fade"
          data-off={!up || undefined}
          data-late
          style={place(COL)}
          aria-label={w.label}
        >
          <header className="ps-wordhead">
            <span className="ps-label">{w.label}</span>
            <span className="ps-by">{w.shownBy}</span>
          </header>
          <Clue w={w} size={3.2} />
          <Times w={w} />
          <Tape
            w={w}
            width={COL.w}
            style={{ marginTop: "calc(var(--u) * 0.8)" }}
          />
          <GoList
            w={w}
            side={side}
            stacked={stacked}
            style={{ flex: "1 1 0", minHeight: 0 }}
          />
          <Counts w={w} />
        </section>
      )}

      <CastKey
        members={p.members}
        lit={w !== null ? w.people : p.replay.lit}
        now={w?.now ?? null}
        form="row"
        style={place({ x: 3.5, y: 60.5, w: 113, h: 4.6 })}
      />
    </>
  );
}
