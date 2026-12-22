// A puzzle's face in the list: its black squares, and a dot of ink in each square with a letter, so
// a grid half filled looks half filled. Decorative: the card's words say the same.
import type { PuzzleSummary } from "../contracts";

/** One path of `size` squares set in the middle of each square listed. */
const squares = (list: readonly number[], cols: number, size: number): string =>
  list
    .map((i) => {
      const inset = (1 - size) / 2;
      const x = (i % cols) + inset;
      const y = Math.floor(i / cols) + inset;
      return `M${x} ${y}h${size}v${size}h${-size}z`;
    })
    .join("");

export function GridPicture({
  puzzle: { rows, cols, blocks, filled },
  className,
}: {
  puzzle: Pick<PuzzleSummary, "rows" | "cols" | "blocks" | "filled">;
  className?: string;
}) {
  const lines =
    Array.from({ length: cols - 1 }, (_, i) => `M${i + 1} 0V${rows}`).join("") +
    Array.from({ length: rows - 1 }, (_, i) => `M0 ${i + 1}H${cols}`).join("");
  return (
    <svg viewBox={`0 0 ${cols} ${rows}`} className={className} aria-hidden>
      <rect width={cols} height={rows} fill="var(--silhouette-open)" />
      <path d={squares(blocks, cols, 1)} fill="var(--silhouette-block)" />
      <path
        d={lines}
        stroke="var(--silhouette-line)"
        strokeWidth={0.6}
        vectorEffect="non-scaling-stroke"
        fill="none"
      />
      <path
        d={squares(filled, cols, 0.34)}
        fill="var(--silhouette-block)"
        opacity={0.6}
      />
      <rect
        width={cols}
        height={rows}
        fill="none"
        stroke="var(--silhouette-frame)"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
