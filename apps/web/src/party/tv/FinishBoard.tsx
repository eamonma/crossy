// The TV's finished board: the endgame's stage board (StageBoard), each letter over a wash of
// whoever wrote it, and on a finish this TV saw live the bloom over it, each square's writer's
// colour pulled toward the house gold, rising, holding, then lifting off (phase.ts tvBloom).
//
// The TV has no keystrokes, only the board: the standing letters and their writers
// (GameStore.writerOf). A completed room's letters are all right (the server completes a room only
// on a correct board), so every square takes its writer's wash; the TV never learns more (INV-6).
import { useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { EndingRest } from "../../art/ending/EndingBoard";
import { useEndingUp } from "../../art/ending/EndingProvider";
import type { Puzzle } from "../../domain/types";
import { StageBoard } from "../../endgame/StageBoard";
import type { StageBoardApi } from "../../endgame/StageBoard";
import type { BloomPhase } from "../../endgame/bloom";
import { GlazedRest } from "../../endgame/titles/GlazedRest";
import type { RestGlaze } from "../../endgame/titles/GlazedRest";
import { UNIT, viewBoxOf, xOf, yOf } from "../../grid/units";

const NO_DOTS: ReadonlySet<number> = new Set();
/** How much of each person's colour the bloom keeps against the gold anchor (tv.css). */
const BLOOM_MIX = 38;

/** The square's paint as the stage board reads it: one letter, standing and right. */
type Standing = NonNullable<Parameters<StageBoardApi["set"]>[1]>;

export function FinishBoard({
  puzzle,
  letters,
  writers,
  colorOf,
  bloom,
  glaze = null,
  finish = null,
  aside = false,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  /** Each square's writer, where known. */
  writers: ReadonlyMap<number, string>;
  colorOf: (userId: string | null) => string;
  bloom: BloomPhase;
  /** The titles' earned squares, glazed at rest once the reveal is over (endgame/titles). */
  glaze?: RestGlaze | null;
  /** With titles to stage, the finish's clay in the bloom's place (endgame/titles/KilnFinish). */
  finish?: ReactNode;
  /** The finish draws over the board, or a word is lifted out of it, so the letters show in place of what the
   * puzzle ends with. */
  aside?: boolean;
}) {
  const api = useRef<StageBoardApi>(null);
  const ended = useEndingUp(aside);
  const label = Copy.solve.grid.name({ cols: puzzle.cols, rows: puzzle.rows });

  useLayoutEffect(() => {
    const board = api.current;
    if (board === null) return;
    for (const [cell, value] of letters) {
      const userId = writers.get(cell);
      if (userId === undefined) continue;
      const ev: Standing = {
        cell,
        userId,
        value,
        atSeconds: 0,
        correct: true,
        first: true,
      };
      board.set(cell, ev);
    }
    board.setRest(true);
  }, [letters, writers, colorOf]);

  const field = useMemo(() => {
    const out = [];
    for (let cell = 0; cell < puzzle.cols * puzzle.rows; cell++) {
      if (puzzle.blocks.has(cell)) continue;
      const who = writers.get(cell) ?? null;
      out.push(
        <rect
          key={cell}
          x={xOf(puzzle, cell)}
          y={yOf(puzzle, cell)}
          width={UNIT}
          height={UNIT}
          // A style, not the attribute: the field mixes against a custom property.
          style={{
            fill:
              who === null
                ? "var(--tv-gold-anchor)"
                : `color-mix(in oklch, ${colorOf(who)} ${BLOOM_MIX}%, var(--tv-gold-anchor))`,
          }}
        />,
      );
    }
    return out;
  }, [puzzle, writers, colorOf]);

  return (
    <div className="tv-layer">
      <StageBoard
        ref={api}
        puzzle={puzzle}
        log={null}
        letters={letters}
        colorOf={colorOf}
        dots={NO_DOTS}
        interactive={false}
        label={label}
      />
      {!ended && <GlazedRest puzzle={puzzle} glaze={glaze} />}
      <EndingRest puzzle={puzzle} letters={letters} aside={aside} />
      {finish}
      {finish === null && bloom !== "gone" && (
        <svg
          className="tv-overlay tv-bloom"
          data-bloom={bloom}
          viewBox={viewBoxOf(puzzle)}
          aria-hidden
        >
          {field}
        </svg>
      )}
    </div>
  );
}
