// How full a board is, as an invitation to it says so (PROTOCOL.md section 12d, "How full the board is"),
// pinned by vectors/crews/filled.json. The server alone counts. INV-6: a count of squares that hold
// something, right or wrong, in six coarse steps, and never which or what.

/** The least of a board that is each part, in forty-eighths, so that the rule is in whole numbers. */
const PARTS = [
  ["quarter", 9],
  ["third", 14],
  ["half", 20],
  ["twoThirds", 28],
  ["threeQuarters", 34],
  ["nearly", 42],
] as const;

export type FilledPart = (typeof PARTS)[number][0];

export const isFilledPart = (value: unknown): value is FilledPart =>
  PARTS.some(([part]) => part === value);

/** The nearest part, or null where there is too little to say. */
export function filledPart(filled: number, squares: number): FilledPart | null {
  if (squares === 0) return null;
  return (
    PARTS.findLast(([, least]) => filled * 48 >= squares * least)?.[0] ?? null
  );
}
