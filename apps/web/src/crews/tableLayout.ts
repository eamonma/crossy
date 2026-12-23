// Where a chair's name stands round the table, in shares of the table's width. Which chair is where is
// `tableSeats` (vectors/crews/table.json); this only puts the names by the chairs. Pure.
//
// Every length is a share, so the table is any size and the sheet (crews.css) does the arithmetic. How far
// out a chair stands (`OUT`) is `--out`, `--out-back` and `--out-far` there: change both.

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

export interface Place {
  /** From the middle, in shares of the table's width: right and down are positive. */
  readonly x: number;
  readonly y: number;
}
export interface NamePlace extends Place {
  /** Under its chair, or over it. */
  readonly below: boolean;
  /** How far from its middle a name can reach before it is over the table. */
  readonly room: number;
  /** Which way a name longer than that runs instead. */
  readonly outward: "left" | "right";
}

/** Whether a chair is pulled up to the table, or stands back from it. */
export type ChairStands = "up" | "back" | "far";
const OUT: Record<ChairStands, number> = { up: 0.42, back: 0.74, far: 0.92 };

/** The middle of a chair. */
export function chairAt(
  angle: number,
  shape: TableShape,
  stands: ChairStands,
): Place {
  const turn = (angle * Math.PI) / 180;
  const far = shape.top + shape.chair * OUT[stands];
  return { x: Math.sin(turn) * far, y: -Math.cos(turn) * far };
}

/** Over its chair at the head of the table and under it everywhere else, and centred on it. */
export function nameAt(
  angle: number,
  shape: TableShape,
  stands: ChairStands,
): NamePlace {
  const chair = chairAt(angle, shape, stands);
  // A chair at the side has the more room under it.
  const below = chair.y >= -0.06;
  const y = chair.y + (below ? 1 : -1) * shape.chair * 0.62;
  return {
    x: chair.x,
    y,
    below,
    room:
      Math.abs(y) >= shape.top
        ? 1
        : Math.abs(chair.x) - Math.sqrt(shape.top ** 2 - y ** 2),
    outward: chair.x < 0 ? "left" : "right",
  };
}
