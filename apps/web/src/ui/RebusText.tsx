// A square's letters in HTML, on the rebus type ladder (design/solve/REBUS.md R24): the TV's clue
// view and word page and the endgame's word view draw squares as boxes, not SVG, at their own
// size. A single letter is just the letter. A longer value breaks onto the lines the ladder gives,
// at its rung's size against the square's single letter (`--rebus-scale`, which the square's own
// font size multiplies).
import type { CSSProperties } from "react";
import { rebusFace, rebusScale } from "../grid/parts/rebusFace";

/** The style a square's box takes for `value`: its rung against a single letter. */
export function rebusStyle(value: string): CSSProperties {
  return { "--rebus-scale": rebusScale(value) } as CSSProperties;
}

export function RebusText({ value }: { value: string }) {
  if (value.length <= 1) return <>{value}</>;
  const { lines } = rebusFace(value);
  return (
    <span className="rebus-lines">
      {lines.map((line, i) => (
        <span key={i}>{line}</span>
      ))}
    </span>
  );
}
