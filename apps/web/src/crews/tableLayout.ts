// Where a chair's name stands round the table, in shares of the table's width. Which chair is where is
// `tableSeats` (vectors/crews/table.json); this only keeps the names clear of the chairs. Pure.
//
// Every length is a share, so the table is any size and the sheet (crews.css) does the arithmetic.
// `--reach` there is these same numbers: change both.

/** How far a chair stands from the middle, in shares of the table's width. */
export interface TableShape {
  /** The top's radius. */
  readonly top: number;
  /** A chair's width. */
  readonly chair: number;
}

/** With names round it. Many people: a wider top and smaller chairs, so twelve fit. */
export const shapeFor = (people: number): TableShape =>
  people > 7 ? { top: 0.3, chair: 0.112 } : { top: 0.285, chair: 0.132 };

export interface NamePlace {
  /** From the middle, in shares of the table's width: right and down are positive. */
  readonly x: number;
  readonly y: number;
  /** Which of the name's edges is held there. */
  readonly holds: "start" | "end" | "middle";
  readonly below: boolean;
}

/** Whether a chair is pulled up to the table, or stands back from it. */
export type ChairStands = "up" | "back" | "far";
const OUT: Record<ChairStands, number> = { up: 0.98, back: 1.28, far: 1.42 };

/** Beside its chair, or above or below for the chairs at the head and the foot. */
export function nameBeside(
  angle: number,
  shape: TableShape,
  stands: ChairStands,
): NamePlace {
  const turn = (angle * Math.PI) / 180;
  const far = shape.top + shape.chair * OUT[stands] + 0.012;
  const x = Math.sin(turn) * far;
  const y = -Math.cos(turn) * far;
  const side = Math.sin(turn);
  return {
    x,
    y,
    holds: Math.abs(side) < 0.35 ? "middle" : side > 0 ? "start" : "end",
    below: y > 0,
  };
}

/** On a phone every name stands above or below its chair, so none runs off the screen's edge. */
export function nameStacked(
  angle: number,
  shape: TableShape,
  stands: ChairStands,
): NamePlace {
  const beside = nameBeside(angle, shape, stands);
  if (beside.holds === "middle") return beside;
  const turn = (angle * Math.PI) / 180;
  const at = shape.top + shape.chair * (stands === "up" ? 0.42 : 0.74);
  const y = -Math.cos(turn) * at;
  const below = y >= -0.06;
  return {
    x: Math.sin(turn) * at,
    y: y + (below ? 1 : -1) * shape.chair * 0.62,
    holds: "middle",
    below,
  };
}
