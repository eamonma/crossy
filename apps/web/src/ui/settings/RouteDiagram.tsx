// The route diagram (design/settings/UX.md, "Solving"): the word CROSS on a five-square strip in
// the board's own cell colors, R and S prefilled, typing starting on the O. The steps come from
// routeTrace (the real typingAdvanceWithPrefs); this file only draws them. In-word hops arc above
// the word (they belong to the switch above); the end-of-word move arcs below (it belongs to the
// control below). Every arc carries its step number. With Next clue, a detached square sits after
// the word and the last arc lands on it. `at` is the playback position, null at rest.
import {
  ROUTE_WORD,
  traceFrame,
  type RouteSquare,
  type RouteStep,
} from "./routeTrace";

const CELL = 48;
const X0 = 2;
const Y0 = 46;
const NEXT_X = X0 + CELL * ROUTE_WORD.letters.length + 30;
const WIDTH = NEXT_X + CELL + 2;
const HEIGHT = 138;
const ABOVE = Y0 - 3;
const BELOW = Y0 + CELL + 3;

const DRAW = "stroke-dashoffset 420ms var(--ease-out)";
const FADE = "opacity 180ms var(--ease-out)";

function centerX(square: RouteSquare): number {
  return square === "next" ? NEXT_X + CELL / 2 : X0 + CELL * square + CELL / 2;
}

interface Arc {
  readonly d: string;
  readonly head: string;
  readonly dot: { x: number; y: number };
  readonly badge: { x: number; y: number };
}

/** A half-ellipse from one square to another, above the word for a hop, below for the end. */
function arcOf(step: RouteStep): Arc {
  const xs = centerX(step.from);
  const xt = centerX(step.to);
  if (step.kind === "hop") {
    const adjacent = Math.abs(xt - xs) === CELL;
    const inset = adjacent ? 3 : 0;
    const a = xs + inset;
    const b = xt - inset;
    const h = adjacent ? 16 : 22;
    return {
      // Rightward with sweep 1 bows upward.
      d: `M ${a} ${ABOVE} A ${(b - a) / 2} ${h} 0 0 1 ${b} ${ABOVE}`,
      head: `M ${b - 4} ${ABOVE - 5} L ${b} ${ABOVE} L ${b + 4} ${ABOVE - 5}`,
      dot: { x: a, y: ABOVE },
      badge: { x: (a + b) / 2, y: ABOVE - h },
    };
  }
  const h = 26;
  // Below the word: leftward bows down with sweep 1, rightward with sweep 0.
  const sweep = xt < xs ? 1 : 0;
  return {
    d: `M ${xs} ${BELOW} A ${Math.abs(xt - xs) / 2} ${h} 0 0 ${sweep} ${xt} ${BELOW}`,
    head: `M ${xt - 4} ${BELOW + 5} L ${xt} ${BELOW} L ${xt + 4} ${BELOW + 5}`,
    dot: { x: xs, y: BELOW },
    badge: { x: (xs + xt) / 2, y: BELOW + h },
  };
}

/** The diagram's spoken form, derived from the same steps the arcs draw. */
export function describeRoute(steps: readonly RouteStep[]): string {
  const parts = [
    "The word CROSS with R and S already filled. Typing starts on the O.",
  ];
  const filled = ROUTE_WORD.prefilled;
  for (const step of steps) {
    if (step.kind === "hop") {
      if (typeof step.to === "number" && filled.includes(step.to))
        parts.push("The cursor steps onto the filled S.");
      else if (
        typeof step.to === "number" &&
        filled.some((f) => f > step.from && f < (step.to as number))
      )
        parts.push("The cursor jumps over the filled S.");
      continue;
    }
    if (step.to === "next")
      parts.push("At the end it moves to the next clue, leaving the C blank.");
    else if (step.to === step.from)
      parts.push("At the end it stays on the last square.");
    else parts.push("At the end it goes back to the blank C.");
  }
  return parts.join(" ");
}

export function RouteDiagram({
  steps,
  at,
  nextLabel,
}: {
  steps: readonly RouteStep[];
  at: number | null;
  nextLabel: string;
}) {
  const frame = traceFrame(steps, at);
  const typed = new Set(frame.typed);
  const hasNext = steps.some((s) => s.to === "next");
  const inWord = frame.cursor !== "next";

  return (
    <svg
      role="img"
      aria-label={describeRoute(steps)}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="block h-auto w-full max-w-[20rem] select-none"
      data-playing={at !== null}
    >
      {/* The word: board cell colors, the word highlight while the cursor is in it. */}
      {Array.from(ROUTE_WORD.letters).map((letter, i) => {
        const x = X0 + CELL * i;
        const prefilled = ROUTE_WORD.prefilled.includes(i);
        const shown = prefilled || typed.has(i);
        const fill = !inWord
          ? "var(--cell-default)"
          : frame.cursor === i
            ? "var(--cell-current)"
            : "var(--cell-word)";
        return (
          <g key={i}>
            <rect
              x={x}
              y={Y0}
              width={CELL}
              height={CELL}
              fill={fill}
              stroke="var(--stroke)"
              strokeWidth={1}
              style={{ transition: "fill 160ms var(--ease-out)" }}
            />
            <text
              x={x + CELL / 2}
              y={Y0 + CELL / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={24}
              fontWeight={prefilled && !typed.has(i) ? 500 : 600}
              fill={
                prefilled && !typed.has(i)
                  ? "var(--letter)"
                  : "var(--color-text-accent)"
              }
              style={{ opacity: shown ? 1 : 0, transition: FADE }}
            >
              {letter}
            </text>
          </g>
        );
      })}
      <rect
        x={X0}
        y={Y0}
        width={CELL * ROUTE_WORD.letters.length}
        height={CELL}
        fill="none"
        stroke="var(--color-text)"
        strokeWidth={1.5}
      />

      {hasNext && (
        <g>
          <text
            x={NEXT_X + CELL / 2}
            y={Y0 - 10}
            textAnchor="middle"
            fontSize={11}
            fontWeight={500}
            fill="var(--color-text-muted)"
          >
            {nextLabel}
          </text>
          <rect
            x={NEXT_X}
            y={Y0}
            width={CELL}
            height={CELL}
            fill={inWord ? "var(--cell-default)" : "var(--cell-current)"}
            stroke="var(--color-text)"
            strokeWidth={1.5}
            strokeDasharray={inWord ? "4 3" : undefined}
            style={{ transition: "fill 160ms var(--ease-out)" }}
          />
        </g>
      )}

      {/* The moves, numbered in order. Each draws on as its keystroke lands. */}
      {steps.map((step, i) => {
        const arc = arcOf(step);
        const visible = i < frame.moves;
        return (
          <g
            key={`${step.from}-${String(step.to)}`}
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
            <path
              d={arc.head}
              fill="none"
              stroke="var(--color-solid)"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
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
