// The picture of the board making room (design/settings/UX.md, "Board"): an empty grid in
// hairlines, your square a thin outline, three friends, one word with its number, and your clue. No
// letters, black squares, frame, initials or arrows, so that there is one thing to look at. The
// facts, the moments and the paint are makeRoom.ts; this file only draws a frame. A frame with a
// leg is eased into over it, and CSS turns round halfway if the next frame comes first.
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import { UNIT, xOf, yOf } from "../../grid/units";
import {
  DOT_RADIUS,
  MAKE_ROOM,
  PAINT,
  friendColor,
  type MakeRoomFrame,
} from "./makeRoom";

const COPY = Copy.settings.solving.board.makeRoom;
const { grid, named, friends, friendsLeft, legs } = MAKE_ROOM;
const SHAPE = { cols: grid.columns };
const WIDTH = grid.columns * UNIT;
const HEIGHT = grid.rows * UNIT;
/** Room above the grid for the clue, and beside it for the hairlines. */
const VIEW = `-2 -24 ${WIDTH + 4} ${HEIGHT + 26}`;

/** The board's own two curves (styles.css): out as it steps back, in and out as it comes forward. */
const EASE = {
  on: `${legs.on}ms var(--ease-out)`,
  off: `${legs.off}ms cubic-bezier(0.45, 0, 0.55, 1)`,
} as const;

const mixed = (top: string, share: number, under: string): string =>
  `color-mix(in srgb, ${top} ${Math.round(share * 1000) / 10}%, ${under})`;

const inWord = new Set<number>(named.squares);
const friendAt = new Map<number, string>(
  friends.map((f) => [f.square, f.color]),
);

export function MakeRoomDiagram({
  frame,
  on,
  isDark,
}: {
  frame: MakeRoomFrame;
  /** The switch, which the spoken form describes; `frame` is what is drawn now. */
  on: boolean;
  isDark: boolean;
}) {
  const paint = PAINT[isDark ? "dark" : "light"];
  const strength = frame.friends === "faint" ? friendsLeft : 1;
  const word = {
    plain: "var(--cell-default)",
    light: mixed(
      `var(${paint.light.of})`,
      paint.light.share,
      `var(${paint.light.over})`,
    ),
    full: "var(--cell-current)",
  }[frame.named];
  const ease: CSSProperties =
    frame.leg === null
      ? {}
      : {
          transition: `fill ${EASE[frame.leg]}, opacity ${EASE[frame.leg]}`,
        };
  const you = frame.you === "you" ? MAKE_ROOM.you : MAKE_ROOM.before;

  return (
    <svg
      role="img"
      aria-label={on ? COPY.pictureOn : COPY.pictureOff}
      viewBox={VIEW}
      className="block h-auto w-full max-w-58 select-none"
      data-named={frame.named}
      data-friends={frame.friends}
      data-leg={frame.leg ?? undefined}
    >
      {Array.from({ length: grid.columns * grid.rows }, (_, square) => {
        const color = friendAt.get(square);
        return (
          <rect
            key={square}
            data-square={square}
            data-part={
              inWord.has(square)
                ? "named"
                : color !== undefined
                  ? "friend"
                  : undefined
            }
            x={xOf(SHAPE, square)}
            y={yOf(SHAPE, square)}
            width={UNIT}
            height={UNIT}
            stroke="var(--stroke)"
            strokeWidth={1}
            style={{
              fill: inWord.has(square)
                ? word
                : color !== undefined
                  ? mixed(
                      friendColor(color, isDark),
                      paint.coat * strength,
                      "var(--cell-default)",
                    )
                  : "var(--cell-default)",
              ...ease,
            }}
          />
        );
      })}
      {friends.map((f) => (
        <circle
          key={f.color}
          data-friend={f.color}
          cx={xOf(SHAPE, f.square) + 27}
          cy={yOf(SHAPE, f.square) + 27}
          r={DOT_RADIUS}
          fill={friendColor(f.color, isDark)}
          style={{ opacity: strength, ...ease }}
        />
      ))}
      <rect
        data-you={you}
        x={xOf(SHAPE, you) + 2}
        y={yOf(SHAPE, you) + 2}
        width={UNIT - 4}
        height={UNIT - 4}
        fill="none"
        stroke="var(--color-text-muted)"
        strokeWidth={1.75}
      />
      <text
        x={xOf(SHAPE, named.squares[0]) + 3}
        y={yOf(SHAPE, named.squares[0]) + 11}
        fontSize={10}
        fontWeight={700}
        fill="var(--color-text)"
        fillOpacity={paint.number}
      >
        {named.number}
      </text>
      {frame.clue && (
        <text
          x={0}
          y={-9}
          fontSize={11}
          fontWeight={500}
          fill="var(--color-text-muted)"
        >
          {COPY.clue}
        </text>
      )}
    </svg>
  );
}
