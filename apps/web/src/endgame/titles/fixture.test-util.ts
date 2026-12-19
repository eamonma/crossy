// A five-person daily's titles for the reveal's tests: a feat, a moment for two, one for three,
// the room's own moment (it names nobody) and the closer, in playing order, the rarest last.
import type { SaidTitle } from "./reader";

export const CAST = ["ann", "bo", "cy", "dee", "eve"] as const;

const NAMES: Record<string, string> = {
  ann: "Ann",
  bo: "Bo",
  cy: "Cy",
  dee: "Dee",
  eve: "Eve",
};
export const nameOf = (id: string): string => NAMES[id] ?? id;
export const colorOf = (id: string | null): string =>
  `colour-of-${id ?? "nobody"}`;

const said = (
  userIds: readonly string[],
  atSeconds: number,
  name: string,
  line: string,
  cells: readonly number[],
): SaidTitle => ({
  kind: KINDS[name] ?? "zz-unknown",
  userIds,
  atSeconds,
  cells,
  name,
  line,
});

/** Each name's kind, for the animals: drawing only. */
const KINDS: Record<string, string> = {
  "The proofreader": "proofreader",
  "The seesaw": "seesaw",
  "The potluck": "potluck",
  "The hunt": "hunt",
  "The closer": "closer",
  "The sprinter": "sprinter",
  "The slow cooker": "slow-cooker",
};

export const DAILY: readonly SaidTitle[] = [
  said(
    ["ann"],
    120,
    "The proofreader",
    "For putting six wrong letters right in one pass.",
    [16, 17, 18, 31],
  ),
  said(
    ["bo", "cy"],
    500,
    "The seesaw",
    "For 37 Down, passed back and forth four times.",
    [40, 55, 70, 85],
  ),
  said(
    ["ann", "dee", "eve"],
    700,
    "The potluck",
    "For 23 Down, with letters from all three of them.",
    [100, 115, 130],
  ),
  said(
    [],
    1400,
    "The hunt",
    "The grid was full and four squares were wrong. We found them in two minutes.",
    [150, 151, 166, 200],
  ),
  // Out of moment order: the server's order stands.
  said(
    ["eve"],
    1395,
    "The closer",
    "For the very last square, in 14 Across. It held out for two minutes.",
    [212, 213, 214],
  ),
];

export const SOLO: readonly SaidTitle[] = [
  said(["ann"], 60, "The sprinter", "For 14 squares in 28 seconds.", [0, 1, 2]),
  said(
    [],
    900,
    "The slow cooker",
    "You sat down five times over three days.",
    [],
  ),
];
