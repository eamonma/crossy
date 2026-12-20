// The clue hop diagram (design/settings/UX.md, "Solving", Between clues): three stacked clues on a
// 4 by 3 grid in the board's own cell colors, HOPS full on the middle row, the cursor starting on
// the first square. The steps come from clueHop (the real engine tabTarget and backspaceTarget);
// this file only draws them. Next clue arcs on the left, row start to row start; Backspace sweeps
// back across the empty third row to the square it lands on, and a Backspace that stays put draws
// its number on the square. Every move carries its step number. `at` is the playback position,
// null at rest.
import { Copy } from "@crossy/copy/web";
import { HOP_GRID, hopFrame, type HopStep } from "./clueHop";

const SPOKEN = Copy.settings.solving.hop;

const CELL = 34;
const X0 = 44;
const Y0 = 6;
const WIDTH = X0 + CELL * HOP_GRID.cols + 6;
const HEIGHT = Y0 + CELL * HOP_GRID.rows + 6;
const LEFT = X0 - 3;

const DRAW = "stroke-dashoffset 420ms var(--ease-out)";
const FADE = "opacity 180ms var(--ease-out)";

const rowOf = (cell: number): number => Math.floor(cell / HOP_GRID.cols);
const colOf = (cell: number): number => cell % HOP_GRID.cols;
const cx = (cell: number): number => X0 + CELL * colOf(cell) + CELL / 2;
const cy = (cell: number): number => Y0 + CELL * rowOf(cell) + CELL / 2;

interface Arc {
  readonly d: string | null;
  readonly head: string | null;
  readonly dot: { x: number; y: number };
  readonly badge: { x: number; y: number };
}

function arcOf(step: HopStep): Arc {
  if (step.kind === "tab") {
    // Row start to row start, bowing left of the grid. Downward with sweep 0 bows left.
    const y1 = cy(step.from);
    const y2 = cy(step.to);
    const rx = Math.abs(rowOf(step.to) - rowOf(step.from)) > 1 ? 26 : 16;
    return {
      d: `M ${LEFT} ${y1} A ${rx} ${(y2 - y1) / 2} 0 0 0 ${LEFT} ${y2}`,
      head: `M ${LEFT - 5} ${y2 - 4} L ${LEFT} ${y2} L ${LEFT - 5} ${y2 + 4}`,
      dot: { x: LEFT, y: y1 },
      badge: { x: LEFT - rx, y: (y1 + y2) / 2 },
    };
  }
  if (step.to === step.from) {
    // Backspace stays put: the number sits on the square's top edge, no arc.
    return {
      d: null,
      head: null,
      dot: { x: cx(step.from), y: cy(step.from) + 9 },
      badge: { x: X0 + CELL * (colOf(step.from) + 1), y: cy(step.from) - 8 },
    };
  }
  // Backspace back to the previous clue: along the empty row, then up into the landing square.
  const p0 = { x: cx(step.from) + 8, y: cy(step.from) + 4 };
  const c = { x: cx(step.to), y: cy(step.from) + 4 };
  const p2 = { x: cx(step.to), y: cy(step.to) + 11 };
  return {
    d: `M ${p0.x} ${p0.y} Q ${c.x} ${c.y} ${p2.x} ${p2.y}`,
    head: `M ${p2.x - 4} ${p2.y + 5} L ${p2.x} ${p2.y} L ${p2.x + 4} ${p2.y + 5}`,
    dot: p0,
    badge: {
      x: 0.25 * p0.x + 0.5 * c.x + 0.25 * p2.x,
      y: 0.25 * p0.y + 0.5 * c.y + 0.25 * p2.y,
    },
  };
}

/** The diagram's spoken form, derived from the same steps the arcs draw. */
export function describeHop(steps: readonly HopStep[]): string {
  const parts: string[] = [SPOKEN.intro];
  const tabs = steps.filter((s) => s.kind === "tab");
  parts.push(
    tabs.some((s) => HOP_GRID.full.includes(s.to))
      ? SPOKEN.stops
      : SPOKEN.skips,
  );
  const back = steps.find((s) => s.kind === "backspace");
  if (back !== undefined)
    parts.push(
      back.to === back.from ? SPOKEN.backspaceStays : SPOKEN.backspaceBack,
    );
  // A space between sentences: right for the languages in view (copy-catalog.md §8).
  return parts.join(" ");
}

export function ClueHopDiagram({
  steps,
  at,
}: {
  steps: readonly HopStep[];
  at: number | null;
}) {
  const frame = hopFrame(steps, at);
  const cleared = new Set(frame.cleared);
  const cursorRow = rowOf(frame.cursor);
  const cells = Array.from(
    { length: HOP_GRID.cols * HOP_GRID.rows },
    (_, i) => i,
  );

  return (
    <svg
      role="img"
      aria-label={describeHop(steps)}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="block h-auto w-3/4 max-w-3xs select-none"
      data-playing={at !== null}
    >
      {cells.map((cell) => {
        const x = X0 + CELL * colOf(cell);
        const y = Y0 + CELL * rowOf(cell);
        const fill =
          cell === frame.cursor
            ? "var(--cell-current)"
            : rowOf(cell) === cursorRow
              ? "var(--cell-word)"
              : "var(--cell-default)";
        const letterAt = HOP_GRID.full.indexOf(cell);
        const letter = letterAt === -1 ? null : HOP_GRID.word[letterAt];
        return (
          <g key={cell}>
            <rect
              x={x}
              y={y}
              width={CELL}
              height={CELL}
              fill={fill}
              stroke="var(--stroke)"
              strokeWidth={1}
              style={{ transition: "fill 160ms var(--ease-out)" }}
            />
            {letter !== null && (
              <text
                x={x + CELL / 2}
                y={y + CELL / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={18}
                fontWeight={500}
                fill="var(--letter)"
                style={{ opacity: cleared.has(cell) ? 0 : 1, transition: FADE }}
              >
                {letter}
              </text>
            )}
          </g>
        );
      })}
      <rect
        x={X0}
        y={Y0}
        width={CELL * HOP_GRID.cols}
        height={CELL * HOP_GRID.rows}
        fill="none"
        stroke="var(--color-text)"
        strokeWidth={1.5}
      />

      {steps.map((step, i) => {
        const arc = arcOf(step);
        const visible = i < frame.moves;
        return (
          <g
            key={`${step.kind}-${step.from}-${step.to}`}
            style={{
              opacity: visible ? 1 : 0,
              transition: visible ? FADE : "none",
            }}
          >
            <circle
              cx={arc.dot.x}
              cy={arc.dot.y}
              r={2.5}
              fill="var(--color-solid)"
            />
            {arc.d !== null && (
              <path
                d={arc.d}
                fill="none"
                stroke="var(--color-solid)"
                strokeWidth={2}
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="1"
                style={{
                  strokeDashoffset: visible ? 0 : 1,
                  transition: visible ? DRAW : "none",
                }}
              />
            )}
            {arc.head !== null && (
              <path
                d={arc.head}
                fill="none"
                stroke="var(--color-solid)"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <circle
              cx={arc.badge.x}
              cy={arc.badge.y}
              r={8}
              fill="var(--color-text)"
            />
            <text
              x={arc.badge.x}
              y={arc.badge.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={10}
              fontWeight={700}
              fill="var(--color-panel)"
            >
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
