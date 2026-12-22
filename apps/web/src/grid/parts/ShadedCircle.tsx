// A shaded circle on a square (DESIGN.md section 7: a render variant of circles): the ring's own
// circle filled with a soft wash of the clue number's ink, as iOS draws it (GridModule.shadeAlpha).
// Grey on purpose: colour on the board is people. A board draws it straight over the square's
// ground, whatever the ground says (your word, the cursor, a check, a friend), and under the
// number and the letter.

/** The square's side, in the board's units (CrosswordGrid's module). */
const CELL = 36;

/** The wash's strength over the ground, the phones' own. */
export const SHADE_ALPHA = 0.18;

export function ShadedCircle({
  cell,
  left,
  top,
  className,
}: {
  cell: number;
  /** The square's corner, in the board's units. */
  left: number;
  top: number;
  className?: string;
}) {
  return (
    <circle
      data-shaded={cell}
      className={className}
      cx={left + CELL / 2}
      cy={top + CELL / 2}
      r={CELL / 2.1}
      fill="var(--clue-number)"
      fillOpacity={SHADE_ALPHA}
      pointerEvents="none"
    />
  );
}
