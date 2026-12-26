import { SQUARES, type SquareName } from "@crossy/icons";

/** One of Crossy's own icons, standing for a feature: New game, Search, Puzzles, Slop, the Studio. A
 * stock icon stays wherever it says what a press does (a plus that adds, a pencil that edits). */
export function SquareIcon({
  name,
  className,
}: {
  name: SquareName;
  className?: string;
}) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden
      className={className}
    >
      <path d={SQUARES[name]} />
    </svg>
  );
}
