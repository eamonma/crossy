// The layers only the Studio's board has: where black squares would go, letters about to go, the
// cursor on a black square, and the ring round a rebus being composed. The shared ones are apps/web/src/grid/layers.
import { memo, useEffect, useMemo, useRef } from "react";
import { useGrid } from "../../grid/GridHost";
import { Outline, Tint } from "../../grid/layers";
import { useSource } from "../../grid/source";
import type { Source } from "../../grid/source";
import { UNIT, xOf, yOf } from "../../grid/units";
import type { EntryView, GridSlices, Tool } from "../contracts";
import { entryAimed, entryPressed } from "./asking";
import type { EntryAsk } from "./asking";
import type { Stroke } from "./intents";

/**
 * Where black squares would go or come out, with their partners: under the pointer while the tool is
 * in hand, and along the line while one is drawn. It listens to the host's hover itself, so moving
 * the mouse draws this and nothing else.
 */
export const SymmetryPreview = memo(function SymmetryPreview({
  slices,
  tool,
  stroke,
}: {
  slices: Pick<GridSlices, "pattern" | "partnersOf">;
  tool: Tool;
  stroke: Source<Stroke | null>;
}) {
  const hover = useSource(useGrid().hover);
  const drawn = useSource(stroke);
  const { pattern, partnersOf } = slices;
  const shown =
    drawn ??
    (tool === "blackSquares" && hover !== null
      ? { adding: !pattern.blocks.has(hover), squares: [hover] }
      : null);
  if (shown === null) return null;
  const squares = new Set(shown.squares.flatMap((s) => [s, ...partnersOf(s)]));
  return (
    <g
      data-preview={shown.adding ? "add" : "remove"}
      opacity={drawn === null ? 0.3 : 0.7}
    >
      <Tint
        squares={squares}
        paint={shown.adding ? "var(--cell-block)" : "var(--cell-default)"}
      />
    </g>
  );
});

/** A ring just inside a square, for a square whose ground cannot say it. */
export const Ring = memo(function Ring({
  square,
  paint,
}: {
  square: number;
  paint: string;
}) {
  const { shape } = useGrid();
  return (
    <rect
      x={xOf(shape, square) + 1.25}
      y={yOf(shape, square) + 1.25}
      width={UNIT - 2.5}
      height={UNIT - 2.5}
      fill="none"
      stroke={paint}
      strokeWidth={2.5}
    />
  );
});

/** Letters a command would take out, faded to the paper under them while it is pointed at. */
export const Losing = memo(function Losing({
  squares,
}: {
  squares: Source<ReadonlySet<number>>;
}) {
  return (
    <g data-layer="losing" opacity={0.75}>
      <Tint squares={useSource(squares)} paint="var(--cell-default)" />
    </g>
  );
});

/** While the grid is asked for an entry: the one a press here would name, or that the keys have got
 * to. It listens to the hover itself, as the preview of black squares does. */
export const Aimed = memo(function Aimed({
  ask,
  entries,
  edge = false,
}: {
  ask: EntryAsk;
  entries: readonly EntryView[];
  /** Its line, which goes over the letters, in place of its ground. */
  edge?: boolean;
}) {
  const hover = useSource(useGrid().hover);
  const asked = useSource(ask.now);
  const was = useRef(hover);
  useEffect(() => {
    if (was.current === hover) return;
    was.current = hover;
    if (hover !== null) ask.pointed();
  }, [ask, hover]);
  const entry =
    asked === null
      ? null
      : asked.aim !== null
        ? entryAimed(entries, asked.aim, asked.by)
        : hover === null
          ? null
          : (entryPressed(entries, hover, asked.by)?.entry ?? null);
  const squares = useMemo(
    () => (entry === null ? null : new Set(entry.squares)),
    [entry],
  );
  return edge ? (
    <Outline squares={squares} paint="var(--area-edge)" />
  ) : (
    <Tint squares={squares} paint="var(--cell-area)" />
  );
});
