// Slop's mascot, as he was drawn (the approved prototype): a square with eyes on a 120 by 160 field, his
// feet on 152, and one drawing for each job. Points are SVG's.

export type Pose =
  /** Greets. */
  | "stand"
  | "lean"
  /** Reads the words, with a pointer. */
  | "point"
  /** Reads a note nobody else can see. */
  | "note"
  /** Hauls a black square about. */
  | "carry"
  /** Gives up. */
  | "kick"
  /** Writes clues. */
  | "write"
  /** Rests. */
  | "flat"
  /** Cheers. */
  | "bow"
  /** Will not. */
  | "back"
  /** It did not work. */
  | "stuck";

export interface Drawing {
  /** The middle of his body, and how far it is turned. */
  readonly body: readonly [x: number, y: number, turn: number];
  readonly legs: readonly string[];
  /** The other half of a stride. */
  readonly stride?: readonly string[];
  readonly arms: readonly string[];
  readonly pen?: readonly [x1: number, y1: number, x2: number, y2: number];
  readonly holds?: "square" | "note";
  readonly desk?: true;
  readonly eyes?: "shut" | "wide" | "down" | "none";
}

export const POSES: Readonly<Record<Pose, Drawing>> = {
  stand: {
    body: [60, 58, -4],
    legs: ["52 84 50 118 48 150", "70 84 71 118 73 150"],
    arms: ["37 62 22 80 25 98", "84 60 101 72 100 92"],
    pen: [101, 30, 101, 152],
  },
  lean: {
    body: [54, 60, -14],
    legs: ["48 86 40 118 36 150", "64 84 72 116 58 150"],
    arms: ["32 66 18 80 30 92", "78 54 94 50 104 60"],
    pen: [104, 22, 108, 152],
  },
  point: {
    body: [58, 84, -2],
    legs: ["50 110 46 130 44 150", "68 110 70 130 74 150"],
    arms: ["35 86 22 96 28 108", "80 78 92 60 90 46"],
    pen: [84, 78, 98, 4],
  },
  note: {
    body: [60, 66, 4],
    legs: ["51 92 48 120 46 150", "69 92 71 120 74 150"],
    arms: ["36 72 24 90 40 102", "84 74 97 92 82 102"],
    holds: "note",
    eyes: "down",
  },
  carry: {
    body: [60, 72, 5],
    legs: ["52 97 34 116 22 138", "70 96 88 114 82 148"],
    stride: ["52 97 66 118 58 150", "70 96 58 118 40 134"],
    arms: ["38 70 22 50 32 30", "82 68 98 48 88 30"],
    holds: "square",
  },
  kick: {
    body: [50, 62, -12],
    legs: ["46 88 42 120 44 150", "62 84 88 90 112 78"],
    arms: ["28 62 12 44 6 58", "74 54 90 40 104 46"],
  },
  write: {
    body: [52, 74, 8],
    legs: ["42 98 32 126 58 134", "62 98 78 118 74 150"],
    arms: ["30 78 26 98 48 106", "76 78 88 92 84 104"],
    pen: [70, 128, 104, 62],
    desk: true,
  },
  flat: {
    body: [38, 128, -90],
    legs: ["62 122 88 120 114 124", "62 138 88 142 114 140"],
    arms: ["34 104 48 94 62 98", "30 150 48 152 60 150"],
    eyes: "shut",
  },
  bow: {
    body: [66, 78, 34],
    legs: ["50 92 48 122 46 150", "62 100 66 126 68 150"],
    arms: ["52 58 28 48 12 36", "82 96 88 112 72 118"],
  },
  back: {
    body: [60, 80, 3],
    legs: ["50 106 30 128 40 150", "72 106 92 128 80 150"],
    arms: ["36 84 24 104 40 116", "84 84 96 104 80 116"],
    eyes: "none",
  },
  stuck: {
    body: [60, 122, 176],
    legs: ["50 96 40 66 52 38", "70 96 84 68 76 34"],
    arms: ["36 126 18 136 14 150", "84 126 102 136 106 150"],
    eyes: "wide",
  },
};
