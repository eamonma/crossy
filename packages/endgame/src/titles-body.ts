// A room's titles on the wire (design/post-game/ENDGAME.md section 5.9; PROTOCOL.md section 12;
// vectors/endgame/titles/lines.json). The structured titles are stored once with the picks; the
// words are chosen here, on read, as keys with typed values, exactly as a pick's sentences are:
// the server chooses the key, a device looks it up under `endgame.title.` and formats the values.
// No threshold is applied here: every choice reads a stored fact.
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

/** A title's typed value: a sentence's, or a region by name. */
export type TitleValue = SentenceValue | { readonly region: Region };

type TitleType =
  "user" | "clue" | "duration" | "time" | "count" | "number" | "region";

/**
 * Every key a title can say, with its arguments' names and types. The authority is
 * vectors/endgame/titles/keys.json; a test holds this list to it, and another holds
 * copy/endgame.yaml to it.
 */
export const TITLE_KEYS: readonly {
  readonly key: string;
  readonly args: Readonly<Record<string, TitleType>>;
}[] = [
  { key: "credit.run", args: { count: "count" } },
  { key: "credit.runDetail", args: { span: "duration", time: "time" } },
  { key: "credit.brokeQuiet", args: { clue: "clue", span: "duration" } },
  { key: "credit.brokeDrought", args: { clue: "clue", span: "duration" } },
  { key: "credit.followed", args: { count: "count", window: "duration" } },
  { key: "credit.fixed", args: { count: "count" } },
  { key: "credit.wroteOver", args: { count: "count" } },
  { key: "credit.wroteOverBack", args: { span: "duration" } },
  { key: "credit.calledCheck", args: {} },
  { key: "credit.calledCheckDetail", args: { time: "time", count: "count" } },
  { key: "credit.firstBack", args: { span: "duration" } },
  { key: "credit.lastSquare", args: {} },
  { key: "credit.lastSquareDetail", args: { clue: "clue", time: "time" } },
  { key: "credit.lastSquareFound", args: { span: "duration" } },
  { key: "credit.openedRegion", args: { clue: "clue", region: "region" } },
  { key: "credit.tookRegion", args: { region: "region" } },
  { key: "credit.tookRegionDetail", args: { count: "count" } },
  { key: "credit.wholeWord", args: { clue: "clue" } },
  { key: "credit.wholeWordDetail", args: { count: "count", time: "time" } },
  { key: "credit.inARow", args: { count: "count" } },
  { key: "credit.closedRegion", args: { region: "region" } },
  { key: "credit.startedWord", args: { clue: "clue" } },
  { key: "credit.startedWordDetail", args: { time: "time" } },
  { key: "credit.squaresIn", args: { count: "count", clue: "clue" } },
  { key: "shared.hands", args: { count: "count", clue: "clue" } },
  { key: "shared.backAndForth", args: { clue: "clue" } },
  { key: "shared.tugOfWar", args: { clue: "clue" } },
  { key: "shared.lastTwo", args: {} },
  { key: "room.backIn", args: { squares: "number", count: "count" } },
  { key: "room.backAtOnce", args: { count: "count" } },
  { key: "room.backInDetail", args: { count: "count", span: "duration" } },
  { key: "room.everybodyIn", args: { clue: "clue" } },
  { key: "room.everybodyInDetail", args: { count: "count" } },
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
  readonly line: TitleLine;
  readonly detail: TitleLine | null;
}

export interface SharedView {
  readonly kind: SharedCredit["kind"];
  readonly userIds: readonly string[];
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly line: TitleLine;
}

export interface RoomView {
  readonly kind: RoomTitle["kind"];
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly line: TitleLine;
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
const span = (n: number): TitleValue => ({ duration: n });
const time = (n: number): TitleValue => ({ time: n });

/** A credit's line and its detail, from its stored facts. */
function creditWords(
  c: Credit,
  windowSeconds: number,
): [TitleLine, TitleLine | null] {
  const followed = (n: number | null): TitleLine | null =>
    n === null
      ? null
      : line("credit.followed", {
          count: count(n),
          window: span(windowSeconds),
        });
  switch (c.kind) {
    case "run":
      return [
        line("credit.run", { count: count(c.count) }),
        line("credit.runDetail", {
          span: span(c.spanSeconds),
          time: time(c.atSeconds),
        }),
      ];
    case "broke-quiet":
      return [
        line(
          c.quiet === "silence" ? "credit.brokeQuiet" : "credit.brokeDrought",
          {
            clue: clue(c.clue),
            span: span(c.gapSeconds),
          },
        ),
        followed(c.followed),
      ];
    case "fixed":
      return [line("credit.fixed", { count: count(c.count) }), null];
    case "wrote-over":
      return [
        line("credit.wroteOver", { count: count(c.count) }),
        line("credit.wroteOverBack", { span: span(c.backSeconds) }),
      ];
    case "called-check":
      return [
        line("credit.calledCheck"),
        line("credit.calledCheckDetail", {
          time: time(c.atSeconds),
          count: count(c.marked),
        }),
      ];
    case "first-back":
      return [
        line("credit.firstBack", { span: span(c.gapSeconds) }),
        followed(c.followed),
      ];
    case "last-square":
      return [
        line("credit.lastSquare"),
        c.fullSeconds === null
          ? line("credit.lastSquareDetail", {
              clue: clue(c.clue),
              time: time(c.atSeconds),
            })
          : line("credit.lastSquareFound", {
              span: span(secondsBetween(c.fullSeconds, c.atSeconds)),
            }),
      ];
    case "opened-region":
      return [
        line("credit.openedRegion", {
          clue: clue(c.clue),
          region: { region: c.region },
        }),
        null,
      ];
    case "took-region":
      return [
        line("credit.tookRegion", { region: { region: c.region } }),
        line("credit.tookRegionDetail", { count: count(c.count) }),
      ];
    case "whole-word":
      return [
        line("credit.wholeWord", { clue: clue(c.clue) }),
        line("credit.wholeWordDetail", {
          count: count(c.count),
          time: time(c.atSeconds),
        }),
      ];
    case "in-a-row":
      return [line("credit.inARow", { count: count(c.count) }), null];
    case "closed-region":
      return [
        line("credit.closedRegion", { region: { region: c.region } }),
        null,
      ];
    case "started-word":
      return [
        line("credit.startedWord", { clue: clue(c.clue) }),
        line("credit.startedWordDetail", { time: time(c.atSeconds) }),
      ];
    case "squares-in":
      return [
        line("credit.squaresIn", { count: count(c.count), clue: clue(c.clue) }),
        null,
      ];
  }
}

function sharedLine(s: SharedCredit): TitleLine {
  switch (s.kind) {
    case "hands":
      return line("shared.hands", {
        count: count(s.count),
        clue: clue(s.clue),
      });
    case "back-and-forth":
      return line("shared.backAndForth", { clue: clue(s.clue) });
    case "tug-of-war":
      return line("shared.tugOfWar", { clue: clue(s.clue) });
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
        line("room.everybodyInDetail", { count: count(r.count) }),
      ];
    case "intermission":
      return [
        line(
          r.unit === "days" ? "room.intermissionDays" : "room.intermission",
          {
            count: count(r.count),
          },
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

/** The `titles` of GET /games/{id}/picks, from a room's stored titles and stored window. */
export function titlesBody(stored: Titles, windowSeconds: number): TitlesView {
  return {
    credits: stored.credits.map((c): CreditView => {
      const [l, detail] = creditWords(c, windowSeconds);
      return {
        userId: c.userId,
        kind: c.kind,
        atSeconds: c.atSeconds,
        cells: c.cells,
        line: l,
        detail,
      };
    }),
    shared: stored.shared.map((s): SharedView => ({
      kind: s.kind,
      userIds: s.userIds,
      atSeconds: s.atSeconds,
      cells: s.cells,
      line: sharedLine(s),
    })),
    bows: [...stored.bows],
    room:
      stored.room === null
        ? null
        : ((): RoomView => {
            const [l, detail] = roomWords(stored.room);
            return {
              kind: stored.room.kind,
              atSeconds: stored.room.atSeconds,
              cells: stored.room.cells,
              line: l,
              detail,
            };
          })(),
  };
}
