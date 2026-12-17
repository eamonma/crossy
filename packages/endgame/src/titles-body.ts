// A room's titles on the wire (design/post-game/ENDGAME.md section 5.9; PROTOCOL.md section 12;
// vectors/endgame/titles/lines.json). The structured titles are stored once with the picks; the
// words are chosen here, on read, as keys with typed values, exactly as a pick's sentences are:
// the server chooses the key, a device looks it up under `endgame.title.` and formats the values.
//
// Every title is a name and a detail. The name is playful ("The closer", "Mayor of the
// southeast"); the detail is the counted fact under it ("Last square, in 23 Down."). A credit's
// or a shared credit's name is one of a small pool for its kind, picked by the title's own
// squares, so a group that plays every night is not called the same thing every night, and a
// room reads the same on every visit. A room title is its own name. No threshold is applied
// here: every choice reads a stored fact.
//
// INV-6: a line is a key and typed values, user ids, clues, regions, seconds and whole numbers.

import { secondsBetween } from "./clock";
import type { ClueRef } from "./play-log";
import type { SentenceValue } from "./sentences";
import type {
  Credit,
  CreditKind,
  Region,
  RoomTitle,
  SharedCredit,
  Titles,
} from "./title";

/**
 * A title's typed value: a sentence's, a region by name, or a numeral, a whole number the device
 * writes out for prose (0 to 9 in words, 10 up in digits).
 */
export type TitleValue =
  SentenceValue | { readonly region: Region } | { readonly numeral: number };

type TitleType =
  | "user"
  | "clue"
  | "duration"
  | "time"
  | "count"
  | "number"
  | "region"
  | "numeral";

type SharedKind = SharedCredit["kind"];

/**
 * Each kind's names, in pool order. The authority is vectors/endgame/titles/keys.json's `names`;
 * a test holds this to it. A pool in use never changes length, since its length picks the name.
 */
export const TITLE_NAMES: Readonly<
  Record<CreditKind | SharedKind, readonly string[]>
> = {
  run: ["name.run.a", "name.run.b", "name.run.c"],
  "broke-quiet": [
    "name.brokeQuiet.a",
    "name.brokeQuiet.b",
    "name.brokeQuiet.c",
  ],
  fixed: ["name.fixed.a", "name.fixed.b", "name.fixed.c"],
  "wrote-over": ["name.wroteOver.a", "name.wroteOver.b", "name.wroteOver.c"],
  "called-check": [
    "name.calledCheck.a",
    "name.calledCheck.b",
    "name.calledCheck.c",
  ],
  "first-back": ["name.firstBack.a", "name.firstBack.b", "name.firstBack.c"],
  "last-square": [
    "name.lastSquare.a",
    "name.lastSquare.b",
    "name.lastSquare.c",
  ],
  "opened-region": ["name.openedRegion.a", "name.openedRegion.b"],
  "took-region": ["name.tookRegion.a", "name.tookRegion.b"],
  "whole-word": ["name.wholeWord.a", "name.wholeWord.b", "name.wholeWord.c"],
  "in-a-row": ["name.inARow.a", "name.inARow.b", "name.inARow.c"],
  "closed-region": ["name.closedRegion.a", "name.closedRegion.b"],
  "started-word": [
    "name.startedWord.a",
    "name.startedWord.b",
    "name.startedWord.c",
  ],
  "squares-in": ["name.squaresIn.a", "name.squaresIn.b"],
  hands: ["name.hands.a", "name.hands.b", "name.hands.c"],
  "back-and-forth": [
    "name.backAndForth.a",
    "name.backAndForth.b",
    "name.backAndForth.c",
  ],
  "tug-of-war": ["name.tugOfWar.a", "name.tugOfWar.b", "name.tugOfWar.c"],
  "last-two": ["name.lastTwo.a", "name.lastTwo.b"],
};

/** The arguments every name of a kind takes: a region, a clue, or none. */
const NAME_ARGS: Partial<
  Record<CreditKind | SharedKind, Readonly<Record<string, TitleType>>>
> = {
  "opened-region": { region: "region" },
  "took-region": { region: "region" },
  "closed-region": { region: "region" },
  "squares-in": { clue: "clue" },
};

/** A count a detail prints: `count` selects the plural, `amount` is the same number written. */
const COUNTED = { count: "count", amount: "numeral" } as const;

/**
 * Every key a title can say, with its arguments' names and types: the names, the details, and the
 * room titles. The authority is vectors/endgame/titles/keys.json; a test holds this list to it,
 * and another holds copy/endgame.yaml to it.
 */
export const TITLE_KEYS: readonly {
  readonly key: string;
  readonly args: Readonly<Record<string, TitleType>>;
}[] = [
  ...Object.entries(TITLE_NAMES).flatMap(([kind, pool]) =>
    pool.map((key) => ({
      key,
      args: { ...(NAME_ARGS[kind as CreditKind | SharedKind] ?? {}) },
    })),
  ),
  { key: "credit.run", args: { ...COUNTED, span: "duration" } },
  { key: "credit.brokeQuiet", args: { clue: "clue", span: "duration" } },
  { key: "credit.brokeDrought", args: { clue: "clue", span: "duration" } },
  { key: "credit.fixed", args: { ...COUNTED } },
  { key: "credit.fixedIn", args: { ...COUNTED, clue: "clue" } },
  { key: "credit.wroteOver", args: { ...COUNTED, span: "duration" } },
  { key: "credit.calledCheck", args: { time: "time", ...COUNTED } },
  { key: "credit.firstBack", args: { span: "duration" } },
  { key: "credit.lastSquare", args: { clue: "clue" } },
  { key: "credit.lastSquareFound", args: { span: "duration" } },
  { key: "credit.openedRegion", args: { clue: "clue" } },
  { key: "credit.tookRegion", args: { ...COUNTED } },
  { key: "credit.wholeWord", args: { ...COUNTED, clue: "clue" } },
  { key: "credit.inARow", args: { ...COUNTED } },
  { key: "credit.closedRegion", args: { ...COUNTED } },
  { key: "credit.closedRegionLast", args: {} },
  { key: "credit.startedWord", args: { clue: "clue", time: "time" } },
  { key: "credit.squaresIn", args: { ...COUNTED } },
  { key: "shared.hands", args: { ...COUNTED, clue: "clue" } },
  { key: "shared.backAndForth", args: { ...COUNTED, clue: "clue" } },
  { key: "shared.tugOfWar", args: { ...COUNTED, clue: "clue" } },
  { key: "shared.lastTwo", args: {} },
  { key: "room.backIn", args: { squares: "number", count: "count" } },
  { key: "room.backAtOnce", args: { count: "count" } },
  { key: "room.backInDetail", args: { count: "count", span: "duration" } },
  { key: "room.everybodyIn", args: { clue: "clue" } },
  { key: "room.everybodyInDetail", args: { ...COUNTED } },
  { key: "room.intermission", args: { count: "count" } },
  { key: "room.intermissionDays", args: { count: "count" } },
  { key: "room.intermissionDetail", args: { span: "duration" } },
  { key: "room.hunt", args: { count: "count" } },
  { key: "room.huntDetail", args: { full: "time", done: "time" } },
];

/** One line on the wire: a key under `endgame.title.`, and one typed value an argument. */
export interface TitleLine {
  readonly key: string;
  readonly args: Readonly<Record<string, TitleValue>>;
}

export interface CreditView {
  readonly userId: string;
  readonly kind: CreditKind;
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: TitleLine;
  readonly detail: TitleLine;
}

export interface SharedView {
  readonly kind: SharedKind;
  readonly userIds: readonly string[];
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: TitleLine;
  readonly detail: TitleLine;
}

export interface RoomView {
  readonly kind: RoomTitle["kind"];
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: TitleLine;
  readonly detail: TitleLine;
}

/** The `titles` of the picks response, exactly. */
export interface TitlesView {
  readonly credits: CreditView[];
  readonly shared: SharedView[];
  readonly bows: string[];
  readonly room: RoomView | null;
}

const line = (
  key: string,
  args: Readonly<Record<string, TitleValue>> = {},
): TitleLine => ({ key, args });
/** A word as a fresh `{ number, direction }`, whatever key order the stored row came back in. */
const clue = (c: ClueRef): TitleValue => ({
  clue: { number: c.number, direction: c.direction },
});
const count = (n: number): TitleValue => ({ count: n });
/** A count a detail prints: the plural's selector and the same number written out. */
const counted = (n: number): Record<string, TitleValue> => ({
  count: count(n),
  amount: { numeral: n },
});
const span = (n: number): TitleValue => ({ duration: n });
const time = (n: number): TitleValue => ({ time: n });
const region = (r: Region): TitleValue => ({ region: r });

/** FNV-1a, 32 bits, over the string's UTF-16 code units. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** A title's name: its kind's pool at FNV-1a of `<kind>:<cells>`, modulo the pool's length. */
function nameOf(
  kind: CreditKind | SharedKind,
  cells: readonly number[],
  args: Readonly<Record<string, TitleValue>> = {},
): TitleLine {
  const pool = TITLE_NAMES[kind];
  return line(pool[fnv1a(`${kind}:${cells.join(",")}`) % pool.length]!, args);
}

/** A credit's name, from its kind and squares, with its region or its word where it takes one. */
function creditName(c: Credit): TitleLine {
  switch (c.kind) {
    case "opened-region":
    case "took-region":
    case "closed-region":
      return nameOf(c.kind, c.cells, { region: region(c.region) });
    case "squares-in":
      return nameOf(c.kind, c.cells, { clue: clue(c.clue) });
    default:
      return nameOf(c.kind, c.cells);
  }
}

/** A credit's detail: the counted fact, from its stored facts. */
function creditDetail(c: Credit): TitleLine {
  switch (c.kind) {
    case "run":
      return line("credit.run", {
        ...counted(c.count),
        span: span(c.spanSeconds),
      });
    case "broke-quiet":
      return line(
        c.quiet === "silence" ? "credit.brokeQuiet" : "credit.brokeDrought",
        { clue: clue(c.clue), span: span(c.gapSeconds) },
      );
    case "fixed":
      return c.clue === null
        ? line("credit.fixed", counted(c.count))
        : line("credit.fixedIn", { ...counted(c.count), clue: clue(c.clue) });
    case "wrote-over":
      return line("credit.wroteOver", {
        ...counted(c.count),
        span: span(c.backSeconds),
      });
    case "called-check":
      return line("credit.calledCheck", {
        time: time(c.atSeconds),
        ...counted(c.marked),
      });
    case "first-back":
      return line("credit.firstBack", { span: span(c.gapSeconds) });
    case "last-square":
      return c.fullSeconds === null
        ? line("credit.lastSquare", { clue: clue(c.clue) })
        : line("credit.lastSquareFound", {
            span: span(secondsBetween(c.fullSeconds, c.atSeconds)),
          });
    case "opened-region":
      return line("credit.openedRegion", { clue: clue(c.clue) });
    case "took-region":
      return line("credit.tookRegion", counted(c.count));
    case "whole-word":
      return line("credit.wholeWord", {
        ...counted(c.count),
        clue: clue(c.clue),
      });
    case "in-a-row":
      return line("credit.inARow", counted(c.count));
    case "closed-region":
      return c.left === 0
        ? line("credit.closedRegionLast")
        : line("credit.closedRegion", counted(c.left));
    case "started-word":
      return line("credit.startedWord", {
        clue: clue(c.clue),
        time: time(c.atSeconds),
      });
    case "squares-in":
      return line("credit.squaresIn", counted(c.count));
  }
}

function sharedDetail(s: SharedCredit): TitleLine {
  switch (s.kind) {
    case "hands":
      return line("shared.hands", { ...counted(s.count), clue: clue(s.clue) });
    case "back-and-forth":
      return line("shared.backAndForth", {
        ...counted(s.count),
        clue: clue(s.clue),
      });
    case "tug-of-war":
      return line("shared.tugOfWar", {
        ...counted(s.count),
        clue: clue(s.clue),
      });
    case "last-two":
      return line("shared.lastTwo");
  }
}

function roomWords(r: RoomTitle): [TitleLine, TitleLine] {
  switch (r.kind) {
    case "back-in":
      return [
        r.seconds === 0
          ? line("room.backAtOnce", { count: count(r.count) })
          : line("room.backIn", {
              squares: { number: r.count },
              count: count(r.seconds),
            }),
        line("room.backInDetail", {
          count: count(r.count),
          span: span(r.backSeconds),
        }),
      ];
    case "everybody-in":
      return [
        line("room.everybodyIn", { clue: clue(r.clue) }),
        line("room.everybodyInDetail", counted(r.count)),
      ];
    case "intermission":
      return [
        line(
          r.unit === "days" ? "room.intermissionDays" : "room.intermission",
          { count: count(r.count) },
        ),
        line("room.intermissionDetail", { span: span(r.gapSeconds) }),
      ];
    case "hunt":
      return [
        line("room.hunt", { count: count(r.count) }),
        line("room.huntDetail", {
          full: time(r.fullSeconds),
          done: time(r.atSeconds),
        }),
      ];
  }
}

/** The `titles` of GET /games/{id}/picks, from a room's stored titles. */
export function titlesBody(stored: Titles): TitlesView {
  return {
    credits: stored.credits.map((c): CreditView => ({
      userId: c.userId,
      kind: c.kind,
      atSeconds: c.atSeconds,
      cells: c.cells,
      name: creditName(c),
      detail: creditDetail(c),
    })),
    shared: stored.shared.map((s): SharedView => ({
      kind: s.kind,
      userIds: s.userIds,
      atSeconds: s.atSeconds,
      cells: s.cells,
      name: nameOf(s.kind, s.cells),
      detail: sharedDetail(s),
    })),
    bows: [...stored.bows],
    room:
      stored.room === null
        ? null
        : ((): RoomView => {
            const [name, detail] = roomWords(stored.room);
            return {
              kind: stored.room.kind,
              atSeconds: stored.room.atSeconds,
              cells: stored.room.cells,
              name,
              detail,
            };
          })(),
  };
}
