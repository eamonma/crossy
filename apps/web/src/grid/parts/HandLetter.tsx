// A handwritten letter in the board's SVG, in the place of the printed one (SquareValue.tsx). Ink, class and the rest
// are the board's to pass, as they are for print. It says its letter, which a shape does not.
import type { ComponentProps } from "react";

export function HandLetter({
  path,
  value,
  left = 0,
  top = 0,
  ...rest
}: {
  path: string;
  /** What it was read as. */
  value: string;
  /** The square's corner, in the board's units. */
  left?: number;
  top?: number;
} & Omit<
  ComponentProps<"path">,
  "d" | "path" | "transform" | "role" | "aria-label"
>) {
  return (
    <path
      {...rest}
      d={path}
      transform={`translate(${left} ${top})`}
      role="img"
      aria-label={value}
    />
  );
}
