// Deluxe's lettering and its square. The letters are one pen's width, drawn with a circle and a straight
// line only. The square is a crossword's own: a circle in a square.
import { Copy } from "@crossy/copy/web";
import { cn } from "@/lib/utils";

/** The pen is 10 wide. Bowls are 16 from their centre at y 34; stems stand on 55. */
const LETTERS = [
  "M37 34A16 16 0 1 0 5 34A16 16 0 1 0 37 34M37 0V55",
  "M52 34H84A16 16 0 1 0 78.3 46.3",
  "M99 0V55",
  "M114 13V34A16 16 0 0 0 146 34M146 13V55",
  "M155 18A16 16 0 0 1 155 50M187 18A16 16 0 0 0 187 50",
  "M196 34H228A16 16 0 1 0 222.3 46.3",
].join("");

/** The name, for large sizes: a thin line runs inside each letter. Its height is the svg's to set. */
export function Deluxe({ className }: { className?: string }) {
  return (
    <span className={cn("plan-deluxe", className)}>
      <span className="sr-only">{Copy.plan.name.deluxe}</span>
      <svg viewBox="0 0 233 55" aria-hidden>
        <path d={LETTERS} />
        <path d={LETTERS} data-line />
      </svg>
    </span>
  );
}

/** A place on Deluxe with nothing in it. */
export function RingSquare() {
  return (
    <svg className="plan-ring" viewBox="0 0 40 40" aria-hidden>
      <circle cx="20" cy="20" r="14.5" />
      <circle cx="20" cy="20" r="5" data-dot />
    </svg>
  );
}
