// Letters: the ones in the grid, the ones shown over it, and the ones that stream past while
// autofill works. All stand on the one type ladder (parts/rebusFace.ts).
import { memo, useLayoutEffect, useRef } from "react";
import { LETTER_STEP } from "../corners";
import { letterPool } from "../dom";
import { useGrid } from "../GridHost";
import { SquareValue } from "../parts/SquareValue";
import type { Source } from "../source";
import { xOf, yOf } from "../units";

const NONE: ReadonlySet<number> = new Set();

/** One square's letters. Its props are all plain values, so one letter's change renders one. */
const Letter = memo(function Letter({
  x,
  y,
  value,
  paint,
  narrow = false,
}: {
  x: number;
  y: number;
  value: string;
  paint: string;
  narrow?: boolean;
}) {
  return (
    <SquareValue
      value={value}
      // A single letter steps clear of the people corner; a rebus narrows its lines instead.
      left={narrow && value.length === 1 ? x + LETTER_STEP.puck : x}
      top={y}
      narrow={narrow}
      fill={paint}
    />
  );
});

/** The letters in the grid. */
export const Letters = memo(function Letters({
  letters,
  gray = NONE,
  narrow = NONE,
  paint = "var(--letter)",
  grayPaint = "var(--letter-pencil)",
}: {
  letters: ReadonlyMap<number, string>;
  /** Letters nobody has settled on: a guess, or a suggestion. */
  gray?: ReadonlySet<number> | undefined;
  /** Squares whose people corner is taken (corners.ts crowded). */
  narrow?: ReadonlySet<number> | undefined;
  paint?: string;
  grayPaint?: string;
}) {
  const { shape } = useGrid();
  return [...letters].map(([square, value]) => (
    <Letter
      key={square}
      x={xOf(shape, square)}
      y={yOf(shape, square)}
      value={value}
      paint={gray.has(square) ? grayPaint : paint}
      narrow={narrow.has(square)}
    />
  ));
});

/** Letters that are not in the grid, over the squares that are empty: a word being tried. */
export const Over = memo(function Over({
  letters,
  under,
  paint,
}: {
  letters: ReadonlyMap<number, string> | null;
  under: ReadonlyMap<number, string>;
  paint: string;
}) {
  const { shape } = useGrid();
  if (letters === null) return null;
  return [...letters].map(([square, value]) =>
    under.has(square) ? null : (
      <Letter
        key={square}
        x={xOf(shape, square)}
        y={yOf(shape, square)}
        value={value}
        paint={paint}
      />
    ),
  );
});

/** Letters that change many times a second. React renders the empty group once; after that a change
 * is a few text writes, and nothing round the grid renders for it. */
export const StreamLetters = memo(function StreamLetters({
  source,
  paint,
}: {
  source: Source<ReadonlyMap<number, string>>;
  paint: string;
}) {
  const { shape } = useGrid();
  const ref = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const group = ref.current;
    if (group === null) return;
    const write = letterPool(group, shape);
    const draw = () => write(source.read());
    draw();
    const stop = source.subscribe(draw);
    return () => {
      stop();
      group.replaceChildren();
    };
  }, [shape, source]);
  return <g ref={ref} fill={paint} textAnchor="middle" />;
});
