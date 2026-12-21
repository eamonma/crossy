// A square's letters in the board's SVG, on the type ladder (design/solve/REBUS.md R20 to R24): the
// one <text> the solve board, the finish bloom, the endgame's board and the TV's lifted word all
// draw. One line to four letters, two from five, tracked a hair; a single letter is the 24-unit
// glyph. Everything but the type itself (ink, class, ref, opacity) is the board's to pass.
import type { ComponentProps } from "react";
import { rebusFace } from "./rebusFace";

type Type =
  "x" | "y" | "fontSize" | "textAnchor" | "letterSpacing" | "children";

/** An empty square's text, kept so a board that paints imperatively has a node to write to. */
const EMPTY = rebusFace("A");

export function SquareValue({
  value,
  left = 0,
  top = 0,
  narrow = false,
  ...rest
}: {
  value: string;
  /** The square's corner, in the board's units. */
  left?: number;
  top?: number;
  /** A friend's puck stands in the square's corner (R22). */
  narrow?: boolean;
} & Omit<ComponentProps<"text">, Type>) {
  const face = value === "" ? EMPTY : rebusFace(value, { narrow });
  const x = left + face.x;
  return (
    <text
      {...rest}
      x={x}
      y={top + face.baselines[0]!}
      fontSize={face.size}
      textAnchor="middle"
      letterSpacing={face.tracking > 0 ? face.tracking : undefined}
    >
      {value !== "" &&
        face.lines.map((line, i) => (
          <tspan key={i} x={x} y={top + face.baselines[i]!}>
            {line}
          </tspan>
        ))}
    </text>
  );
}
