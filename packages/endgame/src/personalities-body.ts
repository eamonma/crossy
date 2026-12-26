// How a personality is said (design/post-game/PERSONALITIES.md; vectors/endgame/personalities/
// lines.json): a name and one counted line, each a key and typed values, as a title is
// (titles-body.ts). The words are copy/personality.yaml's, under `personality.`.
//
// No threshold is applied here: a second line is only for a shape of the fact that the first would
// say badly ("14 of 14 squares").
//
// INV-6: a line is a key and typed values: a clue and whole numbers.

import type { Personality, PersonalityKind } from "./personality";
import type { TitleLine, TitleValue } from "./titles-body";

type ArgType = "clue" | "count" | "number" | "numeral";

/** Each kind's key stem: its name is `<stem>.name`, its lines `<stem>.<line>`. */
const STEM: Readonly<Record<PersonalityKind, string>> = {
  cameo: "cameo",
  metronome: "metronome",
  regular: "regular",
  homebody: "homebody",
  "steady-hand": "steadyHand",
  scribbler: "scribbler",
  "late-bloomer": "lateBloomer",
  "early-bird": "earlyBird",
  workhorse: "workhorse",
  "opening-act": "openingAct",
  meddler: "meddler",
  wanderer: "wanderer",
  "top-billing": "topBilling",
  "all-rounder": "allRounder",
};

/** A count written out: `count` selects the plural, `amount` is the same number to print. */
const COUNTED = { count: "count", amount: "numeral" } as const;
/** A part of a whole, both in digits: `count` is the whole. */
const PART = { part: "number", count: "count" } as const;
const WHOLE = { count: "count" } as const;

const LINES: Readonly<
  Record<
    PersonalityKind,
    readonly (readonly [string, Readonly<Record<string, ArgType>>])[]
  >
> = {
  cameo: [["line", { ...COUNTED, clue: "clue" }]],
  metronome: [["line", COUNTED]],
  regular: [
    ["line", { ...COUNTED }],
    ["lineBoth", {}],
  ],
  homebody: [
    ["line", PART],
    ["lineAll", WHOLE],
  ],
  "steady-hand": [["line", COUNTED]],
  scribbler: [["line", COUNTED]],
  "late-bloomer": [
    ["line", PART],
    ["lineAll", WHOLE],
  ],
  "early-bird": [
    ["line", PART],
    ["lineAll", WHOLE],
  ],
  workhorse: [["line", COUNTED]],
  "opening-act": [["line", COUNTED]],
  meddler: [["line", COUNTED]],
  wanderer: [
    ["line", PART],
    ["lineAll", {}],
  ],
  "top-billing": [["line", COUNTED]],
  "all-rounder": [["line", COUNTED]],
};
const KINDS = Object.keys(STEM) as PersonalityKind[];

/** Each kind's name key and line keys, held to keys.json's `kinds`. */
export const PERSONALITY_KIND_KEYS: Readonly<
  Record<PersonalityKind, { readonly name: string; readonly lines: string[] }>
> = Object.fromEntries(
  KINDS.map((kind) => [
    kind,
    {
      name: `${STEM[kind]}.name`,
      lines: LINES[kind].map(([line]) => `${STEM[kind]}.${line}`),
    },
  ]),
) as Record<
  PersonalityKind,
  { readonly name: string; readonly lines: string[] }
>;

/** Every key a personality can say, with its arguments, held to keys.json. */
export const PERSONALITY_KEYS: readonly {
  readonly key: string;
  readonly args: Readonly<Record<string, ArgType>>;
}[] = KINDS.flatMap((kind) => [
  { key: `${STEM[kind]}.name`, args: {} },
  ...LINES[kind].map(([line, args]) => ({
    key: `${STEM[kind]}.${line}`,
    args,
  })),
]);

/** One personality, said. */
export interface PersonalityView {
  readonly userId: string;
  readonly kind: PersonalityKind;
  readonly name: TitleLine;
  readonly line: TitleLine;
}

const whole = (n: number): Record<string, TitleValue> => ({
  count: { count: n },
});
const counted = (n: number): Record<string, TitleValue> => ({
  ...whole(n),
  amount: { numeral: n },
});
const partOf = (
  part: number,
  n: number,
): [string, Record<string, TitleValue>] =>
  part === n
    ? ["lineAll", whole(n)]
    : ["line", { part: { number: part }, ...whole(n) }];

function lineOf(p: Personality): [string, Record<string, TitleValue>] {
  switch (p.kind) {
    case "cameo":
      return [
        "line",
        {
          ...counted(p.facts.count),
          clue: {
            clue: {
              number: p.facts.clue.number,
              direction: p.facts.clue.direction,
            },
          },
        },
      ];
    case "regular":
      return p.facts.sittings === 2
        ? ["lineBoth", {}]
        : ["line", counted(p.facts.sittings)];
    case "homebody":
      return partOf(p.facts.here, p.facts.count);
    case "late-bloomer":
      return partOf(p.facts.after, p.facts.count);
    case "early-bird":
      return partOf(p.facts.before, p.facts.count);
    case "wanderer":
      return p.facts.rows === p.facts.count
        ? ["lineAll", {}]
        : partOf(p.facts.rows, p.facts.count);
    case "metronome":
      return ["line", counted(p.facts.each)];
    case "scribbler":
      return ["line", counted(p.facts.letters)];
    case "steady-hand":
    case "workhorse":
      return ["line", counted(p.facts.count)];
    case "opening-act":
    case "meddler":
    case "top-billing":
    case "all-rounder":
      return ["line", counted(p.facts.answers)];
  }
}

/** Each personality with its name and line, in the order given. */
export function personalitiesBody(
  people: readonly Personality[],
): PersonalityView[] {
  return people.map((p) => {
    const [line, args] = lineOf(p);
    return {
      userId: p.userId,
      kind: p.kind,
      name: { key: `${STEM[p.kind]}.name`, args: {} },
      line: { key: `${STEM[p.kind]}.${line}`, args },
    };
  });
}
