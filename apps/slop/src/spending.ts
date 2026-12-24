// What is worth telling of what everybody has spent (design/slop/ARCHITECTURE.md section 1a, "Hearing of
// it"): half, four fifths, and all, which is when there is no room for one more puzzle.
import { SLOP_LIMITS } from "@crossy/protocol";

export type SpendingCode =
  "dayHalf" | "dayMost" | "dayAll" | "monthHalf" | "monthMost" | "monthAll";

export interface Reached {
  readonly code: SpendingCode;
  readonly of: "day" | "month";
}

const { dayUsd, monthUsd, puzzleUsd } = SLOP_LIMITS;
const LINES: readonly (Reached & {
  readonly isTrue: (usd: number) => boolean;
})[] = [
  { code: "dayHalf", of: "day", isTrue: (usd) => usd >= dayUsd * 0.5 },
  { code: "dayMost", of: "day", isTrue: (usd) => usd >= dayUsd * 0.8 },
  { code: "dayAll", of: "day", isTrue: (usd) => usd + puzzleUsd > dayUsd },
  { code: "monthHalf", of: "month", isTrue: (usd) => usd >= monthUsd * 0.5 },
  { code: "monthMost", of: "month", isTrue: (usd) => usd >= monthUsd * 0.8 },
  {
    code: "monthAll",
    of: "month",
    isTrue: (usd) => usd + puzzleUsd > monthUsd,
  },
];

/** Every line that is true of what was spent, in US dollars. */
export const reached = (spent: {
  readonly day: number;
  readonly month: number;
}): readonly Reached[] =>
  LINES.filter(({ of, isTrue }) => isTrue(spent[of])).map(({ code, of }) => ({
    code,
    of,
  }));
