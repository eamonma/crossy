// A room's titles on the wire (design/post-game/ENDGAME.md section 5.9; PROTOCOL.md section 12;
// vectors/endgame/titles/lines.json). The structured titles are stored once with the picks; the
// words are chosen here, on read, as keys with typed values, exactly as a pick's sentences are:
// the server chooses the key, a device looks it up under `endgame.title.` and formats the values.
//
// Every title is a name and a line. The name is the kind's one fixed name ("The sprinter"); the
// line is the counted fact, said aloud ("For 14 squares in 28 seconds."). A few kinds have a
// second line for a shape of the fact (every square, one each) or for a solver alone, whose room
// lines take "you" for "we". No threshold is applied here: every choice reads a stored fact.
//
// INV-6: a line is a key and typed values: clues, seconds and whole numbers.

import type { ClueRef } from "./play-log";
import type { SentenceValue } from "./sentences";
import type { Title, TitleKind, Titles } from "./title";

/**
 * A title's typed value: a sentence's, or a numeral, a whole number the device writes out for
 * prose (0 to 9 in words, 10 up in digits).
 */
export type TitleValue = SentenceValue | { readonly numeral: number };

type TitleType = "clue" | "duration" | "time" | "count" | "number" | "numeral";

/** Each kind's key stem: its name is `<stem>.name`, its lines `<stem>.<line>`. */
const STEM: Readonly<Record<TitleKind, string>> = {
  sprinter: "sprinter",
  headliner: "headliner",
  "ice-breaker": "iceBreaker",
  "can-opener": "canOpener",
  saboteur: "saboteur",
  proofreader: "proofreader",
  referee: "referee",
  "house-sitter": "houseSitter",
  bloodhound: "bloodhound",
  closer: "closer",
  safecracker: "safecracker",
  cavalry: "cavalry",
  seesaw: "seesaw",
  "pillow-fight": "pillowFight",
  jinx: "jinx",
  potluck: "potluck",
  hinge: "hinge",
  dominoes: "dominoes",
  "all-hands": "allHands",
  hunt: "hunt",
  "second-wind": "secondWind",
  "slow-cooker": "slowCooker",
  blitz: "blitz",
  "rush-hour": "rushHour",
  wave: "wave",
  "slow-burn": "slowBurn",
  "full-house": "fullHouse",
  veto: "veto",
};

/** A count a line prints: `count` selects the plural, `amount` is the same number written. */
const COUNTED = { count: "count", amount: "numeral" } as const;

/** Each kind's lines and their arguments, in the order keys.json lists them. */
const LINES: Readonly<
  Record<TitleKind, readonly (readonly [string, Readonly<Record<string, TitleType>>])[]>
> = {
  sprinter: [["line", { ...COUNTED, span: "duration" }]],
  headliner: [["line", { ...COUNTED, clue: "clue", span: "duration" }]],
  "ice-breaker": [["line", { clue: "clue", span: "duration" }]],
  "can-opener": [["line", { clue: "clue", span: "duration", ...COUNTED }]],
  saboteur: [["line", { ...COUNTED, span: "duration" }]],
  proofreader: [["line", { ...COUNTED }]],
  referee: [["line", { time: "time", ...COUNTED }]],
  "house-sitter": [["line", { ...COUNTED }]],
  bloodhound: [["line", { ...COUNTED, span: "duration" }]],
  closer: [["line", { clue: "clue", span: "duration" }]],
  safecracker: [["line", { ...COUNTED, clue: "clue" }]],
  cavalry: [["line", { time: "time", ...COUNTED }]],
  seesaw: [
    ["line", { ...COUNTED, clue: "clue" }],
    ["lineEvery", { clue: "clue" }],
  ],
  "pillow-fight": [["line", { ...COUNTED, clue: "clue" }]],
  jinx: [["line", { clue: "clue" }]],
  potluck: [
    ["line", { ...COUNTED, clue: "clue" }],
    ["lineOneEach", { clue: "clue" }],
  ],
  hinge: [["line", { clue: "clue", other: "clue" }]],
  dominoes: [["line", { ...COUNTED, span: "duration" }]],
  "all-hands": [["line", { clue: "clue" }]],
  hunt: [["line", { ...COUNTED, span: "duration" }]],
  "second-wind": [
    ["line", { span: "duration" }],
    ["lineSolo", { span: "duration" }],
  ],
  "slow-cooker": [
    ["line", { ...COUNTED, span: "duration" }],
    ["lineSolo", { ...COUNTED, span: "duration" }],
  ],
  blitz: [["line", { squares: "number", span: "duration" }]],
  "rush-hour": [["line", { squares: "number", ...COUNTED }]],
  wave: [["line", { ...COUNTED, span: "duration" }]],
  "slow-burn": [["line", { span: "duration" }]],
  "full-house": [["line", { ...COUNTED }]],
  veto: [["line", { time: "time" }]],
};

/**
 * Each kind's name key and line keys. The authority is vectors/endgame/titles/keys.json's
 * `kinds`; a test holds this to it.
 */
export const TITLE_KIND_KEYS: Readonly<
  Record<TitleKind, { readonly name: string; readonly lines: string[] }>
> = Object.fromEntries(
  (Object.keys(STEM) as TitleKind[]).map((kind) => [
    kind,
    {
      name: `${STEM[kind]}.name`,
      lines: LINES[kind].map(([line]) => `${STEM[kind]}.${line}`),
    },
  ]),
) as Record<TitleKind, { readonly name: string; readonly lines: string[] }>;

/**
 * Every key a title can say, with its arguments' names and types. The authority is
 * vectors/endgame/titles/keys.json (its keys not retired); a test holds this list to it, and
 * another holds copy/endgame.yaml to it.
 */
export const TITLE_KEYS: readonly {
  readonly key: string;
  readonly args: Readonly<Record<string, TitleType>>;
}[] = (Object.keys(STEM) as TitleKind[]).flatMap((kind) => [
  { key: `${STEM[kind]}.name`, args: {} },
  ...LINES[kind].map(([line, args]) => ({
    key: `${STEM[kind]}.${line}`,
    args,
  })),
]);

/** One line on the wire: a key under `endgame.title.`, and one typed value an argument. */
export interface TitleLine {
  readonly key: string;
  readonly args: Readonly<Record<string, TitleValue>>;
}

/** One title on the wire. `userIds` is empty for a moment that is the whole room's. */
export interface TitleView {
  readonly kind: TitleKind;
  readonly userIds: readonly string[];
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: TitleLine;
  readonly line: TitleLine;
}

/** The `titles` of the picks response, exactly: the reveal in playing order, rarest last. */
export interface TitlesView {
  readonly reveal: TitleView[];
}

/** A word as a fresh `{ number, direction }`, whatever key order the stored row came back in. */
const clue = (c: ClueRef): TitleValue => ({
  clue: { number: c.number, direction: c.direction },
});
/** A count a line prints: the plural's selector and the same number written out. */
const counted = (n: number): Record<string, TitleValue> => ({
  count: { count: n },
  amount: { numeral: n },
});
const span = (n: number): TitleValue => ({ duration: n });
const time = (n: number): TitleValue => ({ time: n });

/** A title's line: its key's last part and its values, from its stored facts. */
function lineOf(
  t: Title,
  solo: boolean,
): [string, Record<string, TitleValue>] {
  switch (t.kind) {
    case "sprinter":
      return [
        "line",
        { ...counted(t.facts.count), span: span(t.facts.spanSeconds) },
      ];
    case "headliner":
      return [
        "line",
        {
          ...counted(t.facts.count),
          clue: clue(t.facts.clue),
          span: span(t.facts.spanSeconds),
        },
      ];
    case "ice-breaker":
      return [
        "line",
        { clue: clue(t.facts.clue), span: span(t.facts.quietSeconds) },
      ];
    case "can-opener":
      return [
        "line",
        {
          clue: clue(t.facts.clue),
          span: span(t.facts.quietSeconds),
          ...counted(t.facts.followed),
        },
      ];
    case "saboteur":
      return [
        "line",
        { ...counted(t.facts.count), span: span(t.facts.backSeconds) },
      ];
    case "proofreader":
      return ["line", counted(t.facts.count)];
    case "referee":
      return ["line", { time: time(t.atSeconds), ...counted(t.facts.marked) }];
    case "house-sitter":
      return ["line", counted(t.facts.count)];
    case "bloodhound":
      return [
        "line",
        { ...counted(t.facts.wrong), span: span(t.facts.huntSeconds) },
      ];
    case "closer":
      return [
        "line",
        { clue: clue(t.facts.clue), span: span(t.facts.heldSeconds) },
      ];
    case "safecracker":
      return ["line", { ...counted(t.facts.tries), clue: clue(t.facts.clue) }];
    case "cavalry":
      return [
        "line",
        { time: time(t.facts.arrivedSeconds), ...counted(t.facts.count) },
      ];
    case "seesaw":
      return t.facts.every
        ? ["lineEvery", { clue: clue(t.facts.clue) }]
        : [
            "line",
            { ...counted(t.facts.handoffs), clue: clue(t.facts.clue) },
          ];
    case "pillow-fight":
      return ["line", { ...counted(t.facts.writes), clue: clue(t.facts.clue) }];
    case "jinx":
      return ["line", { clue: clue(t.facts.clue) }];
    case "potluck":
      return t.facts.oneEach
        ? ["lineOneEach", { clue: clue(t.facts.clue) }]
        : ["line", { ...counted(t.facts.people), clue: clue(t.facts.clue) }];
    case "hinge":
      return [
        "line",
        { clue: clue(t.facts.clue), other: clue(t.facts.other) },
      ];
    case "dominoes":
      return [
        "line",
        { ...counted(t.facts.answers), span: span(t.facts.spanSeconds) },
      ];
    case "all-hands":
      return ["line", { clue: clue(t.facts.clue) }];
    case "hunt":
      return [
        "line",
        { ...counted(t.facts.wrong), span: span(t.facts.huntSeconds) },
      ];
    case "second-wind":
      return [solo ? "lineSolo" : "line", { span: span(t.facts.gapSeconds) }];
    case "slow-cooker":
      return [
        solo ? "lineSolo" : "line",
        { ...counted(t.facts.sittings), span: span(t.facts.wallSeconds) },
      ];
    case "blitz":
      return [
        "line",
        {
          squares: { number: t.facts.squares },
          span: span(t.facts.spanSeconds),
        },
      ];
    case "rush-hour":
      return [
        "line",
        { squares: { number: t.facts.squares }, ...counted(t.facts.people) },
      ];
    case "wave":
      return [
        "line",
        { ...counted(t.facts.people), span: span(t.facts.spanSeconds) },
      ];
    case "slow-burn":
      return ["line", { span: span(t.facts.spanSeconds) }];
    case "full-house":
      return ["line", counted(t.facts.people)];
    case "veto":
      return ["line", { time: time(t.atSeconds) }];
  }
}

/** The `titles` of GET /games/{id}/picks, from a room's stored titles. */
export function titlesBody(stored: Titles): TitlesView {
  return {
    reveal: stored.reveal.map((t): TitleView => {
      const [line, args] = lineOf(t, stored.solo);
      return {
        kind: t.kind,
        userIds: t.userIds,
        atSeconds: t.atSeconds,
        cells: t.cells,
        name: { key: `${STEM[t.kind]}.name`, args: {} },
        line: { key: `${STEM[t.kind]}.${line}`, args },
      };
    }),
  };
}
