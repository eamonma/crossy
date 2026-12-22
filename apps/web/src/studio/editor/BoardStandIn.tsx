// A plain grid in the board's place until the Studio's own board is here: it shows the puzzle,
// takes letters and black squares, and moves the way the solving grid does. Nothing else.
import { useMemo } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { keyEffect } from "../../input/actions";
import { useNavPrefs } from "../../ui/useNavPrefs";
import { BOARD_KEYS, useSession, useStudio } from "../contracts";
import type { StudioBoardProps } from "../contracts";

const UNIT = 36;

export function BoardStandIn({ studio }: StudioBoardProps) {
  const { slices, entries } = useStudio(studio, (state) => state.view);
  const { cursor, direction, tool } = useSession(studio.session, (s) => s);
  const { prefs } = useNavPrefs();
  const { shape, pattern, structure, letters, suggested } = slices;
  const { rows, cols } = shape;
  const filled = useMemo(() => new Set(letters.keys()), [letters]);
  const word = new Set(structure.entryAt(cursor, direction)?.squares);

  const toggleBlack = (square: number): void =>
    studio.run({
      type: pattern.blocks.has(square) ? "removeBlock" : "addBlock",
      squares: [square],
    });
  const onPointerDown = (e: PointerEvent<SVGSVGElement>): void => {
    if (e.button !== 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const col = Math.floor(((e.clientX - box.left) / box.width) * cols);
    const row = Math.floor(((e.clientY - box.top) / box.height) * rows);
    if (col < 0 || row < 0 || col >= cols || row >= rows) return;
    const square = row * cols + col;
    if (tool === "blackSquares") toggleBlack(square);
    else if (pattern.blocks.has(square)) return;
    else if (square !== cursor) studio.session.set({ cursor: square });
    else
      studio.session.set({
        direction: direction === "across" ? "down" : "across",
      });
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ".") {
      e.preventDefault();
      toggleBlack(cursor);
      return;
    }
    const effect = keyEffect(
      {
        grid: pattern,
        filled,
        selection: { cell: cursor, direction },
        frozen: !studio.read().editable,
        prefs,
      },
      e.key,
      e.shiftKey,
    );
    if (effect === null) return;
    e.preventDefault();
    for (const mutation of effect.mutations)
      studio.run(
        mutation.type === "placeLetter"
          ? {
              type: "fill",
              squares: [mutation.cell],
              values: [mutation.value],
            }
          : { type: "clear", squares: [mutation.cell] },
      );
    studio.session.set({
      cursor: effect.selection.cell,
      direction: effect.selection.direction,
    });
  };

  const here = entries.find(
    (entry) => entry.dir === direction && entry.squares.includes(cursor),
  );
  return (
    <div
      className="st-board"
      tabIndex={0}
      role="application"
      aria-label={here?.pattern}
      onKeyDown={onKeyDown}
      {...{ [BOARD_KEYS]: "" }}
      style={{ "--st-ratio": cols / rows } as CSSProperties}
    >
      <svg
        viewBox={`0 0 ${cols * UNIT} ${rows * UNIT}`}
        className="board"
        onPointerDown={onPointerDown}
      >
        {Array.from({ length: rows * cols }, (_, i) => {
          const [x, y] = [(i % cols) * UNIT, Math.floor(i / cols) * UNIT];
          const black = pattern.blocks.has(i);
          const letter = letters.get(i);
          const number = structure.numbers.get(i);
          const paint = black
            ? "var(--cell-block)"
            : i === cursor
              ? "var(--cell-current)"
              : word.has(i)
                ? "var(--cell-word)"
                : "var(--cell-default)";
          return (
            <g key={i}>
              <rect
                x={x}
                y={y}
                width={UNIT}
                height={UNIT}
                fill={paint}
                stroke="var(--stroke)"
                strokeWidth={0.6}
              />
              {number !== undefined && (
                <text
                  x={x + 2.5}
                  y={y + 10}
                  fontSize={9.5}
                  fill="var(--clue-number)"
                >
                  {number}
                </text>
              )}
              {letter !== undefined && (
                <text
                  x={x + UNIT / 2}
                  y={y + 29}
                  textAnchor="middle"
                  fontSize={letter.length > 1 ? 12 : 23}
                  fill={
                    suggested.has(i) ? "var(--letter-pencil)" : "var(--letter)"
                  }
                >
                  {letter}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
