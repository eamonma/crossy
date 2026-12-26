// The room's titles, read and said (design/post-game/ENDGAME.md section 5.9; section 7.2 and
// PROTOCOL.md section 12, the `titles` of GET /games/{id}/picks). The server chooses every title,
// its name and its line, and sends each as a key under `endgame.title.` with typed values. This
// module decodes them, looks each key up and formats each value by its type. It reads no title's
// `kind` for words and applies no threshold.
//
// The table below is the whole of what this build can say: one row per key of
// vectors/endgame/titles/keys.json, bound to its catalog accessor. TypeScript holds each row's
// argument names to the accessor's own, and reader.test.ts holds the names and types to the
// vector. A title whose key, value type or argument this build does not know, or that lacks an
// argument its message takes, is dropped whole: the reveal plays the rest.
//
// The values: a clue is its spoken name (17 Across); `count` and `number` are whole numbers the
// message selects or prints on; `numeral` is a whole number written out for prose, 0 to 9 as
// `endgame.numeral` words it and 10 up as digits; `duration` reads in rounded prose
// (durations.json) and `time`, a moment on the solve clock, is that prose inside
// `endgame.reveal.moment` ("four minutes in").
import { Copy } from "@crossy/copy/web";

/** One line on the wire: a key under `endgame.title.`, and each argument a typed value. */
export interface TitleLine {
  readonly key: string;
  readonly args: Readonly<Record<string, unknown>>;
}

/** One title as sent: the people it names (none for the room's own moment), its moment on the
 * solve clock, the squares it lifts, in the order they went in, and its name and line. */
export interface WireTitle {
  /** Information for drawing and accessibility. Never used to choose words. */
  readonly kind: string;
  readonly userIds: readonly string[];
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: TitleLine;
  readonly line: TitleLine;
}

/** A title this build can say: the wire's facts and its words. */
export interface SaidTitle {
  /** The kind, for drawing only (its porcelain animal, animals.ts); never read for words. */
  readonly kind: string;
  readonly userIds: readonly string[];
  readonly atSeconds: number;
  readonly cells: readonly number[];
  readonly name: string;
  readonly line: string;
}

/** The value types a title's arguments take (keys.json `valueTypes`, less `user`, which no title
 * key uses). */
export type TitleValueType =
  "clue" | "duration" | "time" | "count" | "number" | "numeral";

type Format = (args: Record<string, string | number>) => string;

/** One key's words: its catalog accessor and the value type of each argument. */
export interface Message {
  readonly format: Format;
  readonly types: Readonly<Record<string, TitleValueType>>;
}

type DigitType = "count" | "number";
type WordType = "clue" | "duration" | "time" | "numeral";

/** A message's arguments, each bound to the value types its declared catalog type admits. */
export type Types<A> = {
  readonly [K in keyof A]: A[K] extends number ? DigitType : WordType;
};

export function message<A>(
  format: (args: A) => string,
  types: Types<A>,
): Message {
  return { format: format as unknown as Format, types };
}

export const named = (text: string): Message => ({
  format: () => text,
  types: {},
});

const t = Copy.endgame.title;

const counted = { count: "count", amount: "numeral" } as const;

const MESSAGES: Readonly<Record<string, Message>> = {
  "sprinter.name": named(t.sprinter.name),
  "sprinter.line": message(t.sprinter.line, { ...counted, span: "duration" }),
  "headliner.name": named(t.headliner.name),
  "headliner.line": message(t.headliner.line, {
    ...counted,
    clue: "clue",
    span: "duration",
  }),
  "iceBreaker.name": named(t.iceBreaker.name),
  "iceBreaker.line": message(t.iceBreaker.line, {
    clue: "clue",
    span: "duration",
  }),
  "canOpener.name": named(t.canOpener.name),
  "canOpener.line": message(t.canOpener.line, {
    clue: "clue",
    span: "duration",
    ...counted,
  }),
  "saboteur.name": named(t.saboteur.name),
  "saboteur.line": message(t.saboteur.line, { ...counted, span: "duration" }),
  "proofreader.name": named(t.proofreader.name),
  "proofreader.line": message(t.proofreader.line, counted),
  "referee.name": named(t.referee.name),
  "referee.line": message(t.referee.line, { time: "time", ...counted }),
  "houseSitter.name": named(t.houseSitter.name),
  "houseSitter.line": message(t.houseSitter.line, counted),
  "bloodhound.name": named(t.bloodhound.name),
  "bloodhound.line": message(t.bloodhound.line, {
    ...counted,
    span: "duration",
  }),
  "closer.name": named(t.closer.name),
  "closer.line": message(t.closer.line, { clue: "clue", span: "duration" }),
  "safecracker.name": named(t.safecracker.name),
  "safecracker.line": message(t.safecracker.line, { ...counted, clue: "clue" }),
  "cavalry.name": named(t.cavalry.name),
  "cavalry.line": message(t.cavalry.line, { time: "time", ...counted }),
  "seesaw.name": named(t.seesaw.name),
  "seesaw.line": message(t.seesaw.line, { ...counted, clue: "clue" }),
  "seesaw.lineEvery": message(t.seesaw.lineEvery, { clue: "clue" }),
  "pillowFight.name": named(t.pillowFight.name),
  "pillowFight.line": message(t.pillowFight.line, { ...counted, clue: "clue" }),
  "jinx.name": named(t.jinx.name),
  "jinx.line": message(t.jinx.line, { clue: "clue" }),
  "potluck.name": named(t.potluck.name),
  "potluck.line": message(t.potluck.line, { ...counted, clue: "clue" }),
  "potluck.lineOneEach": message(t.potluck.lineOneEach, { clue: "clue" }),
  "hinge.name": named(t.hinge.name),
  "hinge.line": message(t.hinge.line, { clue: "clue", other: "clue" }),
  "dominoes.name": named(t.dominoes.name),
  "dominoes.line": message(t.dominoes.line, { ...counted, span: "duration" }),
  "allHands.name": named(t.allHands.name),
  "allHands.line": message(t.allHands.line, { clue: "clue" }),
  "hunt.name": named(t.hunt.name),
  "hunt.line": message(t.hunt.line, { ...counted, span: "duration" }),
  "secondWind.name": named(t.secondWind.name),
  "secondWind.line": message(t.secondWind.line, { span: "duration" }),
  "secondWind.lineSolo": message(t.secondWind.lineSolo, { span: "duration" }),
  "slowCooker.name": named(t.slowCooker.name),
  "slowCooker.line": message(t.slowCooker.line, {
    ...counted,
    span: "duration",
  }),
  "slowCooker.lineSolo": message(t.slowCooker.lineSolo, {
    ...counted,
    span: "duration",
  }),
  "blitz.name": named(t.blitz.name),
  "blitz.line": message(t.blitz.line, { squares: "number", span: "duration" }),
  "rushHour.name": named(t.rushHour.name),
  "rushHour.line": message(t.rushHour.line, { squares: "number", ...counted }),
  "wave.name": named(t.wave.name),
  "wave.line": message(t.wave.line, { ...counted, span: "duration" }),
  "slowBurn.name": named(t.slowBurn.name),
  "slowBurn.line": message(t.slowBurn.line, { span: "duration" }),
  "fullHouse.name": named(t.fullHouse.name),
  "fullHouse.line": message(t.fullHouse.line, counted),
  "veto.name": named(t.veto.name),
  "veto.line": message(t.veto.line, { time: "time" }),
};

/** Every key this build can say, with each argument's value type: the web's copy of
 * vectors/endgame/titles/keys.json, for the test that holds the two equal. */
export const TITLE_KEYS: Readonly<
  Record<string, Readonly<Record<string, TitleValueType>>>
> = Object.fromEntries(
  Object.entries(MESSAGES).map(([key, m]) => [key, m.types]),
);

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isWhole = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 0;
const isSeconds = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x) && x >= 0;

/** A whole number written out for prose: zero to nine as words, 10 up as digits. */
export function numeral(value: number): string {
  return value < 10
    ? Copy.endgame.numeral({ digit: `d${value}` })
    : String(value);
}

export type DurationUnit = "underSecond" | "second" | "minute" | "hour" | "day";

/** A span's unit and its rounded amount (durations.json): the largest unit reached, rounding
 * to the nearest, ties up, from the original seconds at each scale; 60 rounded seconds is a
 * minute, 60 rounded minutes an hour, 48 rounded hours two days. */
export function durationParts(seconds: number): {
  unit: DurationUnit;
  amount: number;
} {
  if (seconds < 1) return { unit: "underSecond", amount: 0 };
  const at = (scale: number): number => Math.floor(seconds / scale + 0.5);
  if (at(1) < 60) return { unit: "second", amount: at(1) };
  if (at(60) < 60) return { unit: "minute", amount: at(60) };
  if (at(3600) < 48) return { unit: "hour", amount: at(3600) };
  return { unit: "day", amount: at(86400) };
}

/** A span in rounded prose: "under a second", "four minutes", "19 minutes". */
export function durationProse(seconds: number): string {
  const units = Copy.endgame.reveal.duration;
  const { unit, amount } = durationParts(seconds);
  if (unit === "underSecond") return units.underSecond;
  return units[unit]({ count: amount, amount: numeral(amount) });
}

/** One typed value as its message takes it, or null for a type this build does not know or a
 * value that is not what its type says. */
function formatValue(
  raw: unknown,
): { type: TitleValueType; value: string | number } | null {
  if (!isObject(raw)) return null;
  const members = Object.entries(raw);
  // Exactly one member, whose name is the value's type.
  if (members.length !== 1) return null;
  const [type, value] = members[0] as [string, unknown];
  switch (type) {
    case "clue": {
      if (!isObject(value)) return null;
      const { number, direction } = value;
      if (!isWhole(number)) return null;
      if (direction !== "across" && direction !== "down") return null;
      return { type, value: Copy.solve.clueName({ number, direction }) };
    }
    case "duration":
      return isSeconds(value) ? { type, value: durationProse(value) } : null;
    case "time":
      return isSeconds(value)
        ? {
            type,
            value: Copy.endgame.reveal.moment({ span: durationProse(value) }),
          }
        : null;
    case "count":
    case "number":
      return isWhole(value) ? { type, value } : null;
    case "numeral":
      return isWhole(value) ? { type, value: numeral(value) } : null;
    default:
      return null;
  }
}

/** The title's line in this build's words, or null when it cannot say it whole. */
export const sayLine = (line: TitleLine): string | null =>
  sayWith(MESSAGES, line);

/** A line said from a table of keys, or null when this build cannot say it whole. */
export function sayWith(
  messages: Readonly<Record<string, Message>>,
  line: TitleLine,
): string | null {
  const known = Object.hasOwn(messages, line.key)
    ? messages[line.key]
    : undefined;
  if (known === undefined || !isObject(line.args)) return null;
  // An argument the message does not take is one this build does not know.
  for (const name of Object.keys(line.args))
    if (!Object.hasOwn(known.types, name)) return null;
  const args: Record<string, string | number> = {};
  for (const [name, type] of Object.entries(known.types)) {
    if (!Object.hasOwn(line.args, name)) return null;
    const formatted = formatValue(line.args[name]);
    if (formatted === null || formatted.type !== type) return null;
    args[name] = formatted.value;
  }
  return known.format(args);
}

export function readLine(raw: unknown): TitleLine | null {
  if (
    !isObject(raw) ||
    typeof raw["key"] !== "string" ||
    !isObject(raw["args"])
  )
    return null;
  return { key: raw["key"], args: raw["args"] };
}

function readTitle(raw: unknown): WireTitle | null {
  if (!isObject(raw)) return null;
  const { kind, userIds, atSeconds, cells } = raw;
  const name = readLine(raw["name"]);
  const line = readLine(raw["line"]);
  if (typeof kind !== "string" || name === null || line === null) return null;
  if (!Array.isArray(userIds) || !userIds.every((u) => typeof u === "string"))
    return null;
  if (!isSeconds(atSeconds)) return null;
  if (!Array.isArray(cells) || !cells.every(isWhole)) return null;
  return {
    kind,
    userIds: userIds as string[],
    atSeconds,
    cells: cells as number[],
    name,
    line,
  };
}

/** The titles of a picks body, in the order sent. None for a body without them (a room stored
 * before titles, or a version this server no longer serves); a title not of the contract's shape
 * is dropped and the rest stand. */
export function readTitles(body: unknown): WireTitle[] {
  if (!isObject(body) || !isObject(body["titles"])) return [];
  const reveal = body["titles"]["reveal"];
  if (!Array.isArray(reveal)) return [];
  const out: WireTitle[] = [];
  for (const raw of reveal as unknown[]) {
    const title = readTitle(raw);
    if (title !== null) out.push(title);
  }
  return out;
}

/** The titles this build can say, in the order sent; any it cannot say whole is dropped. */
export function sayTitles(titles: readonly WireTitle[]): SaidTitle[] {
  return titles.flatMap((title) => {
    const name = sayLine(title.name);
    const line = sayLine(title.line);
    if (name === null || line === null) return [];
    return [
      {
        kind: title.kind,
        userIds: title.userIds,
        atSeconds: title.atSeconds,
        cells: title.cells,
        name,
        line,
      },
    ];
  });
}

/** The reveal's closing line: the room's for a shared solve, the solver's alone. */
export function closingLine(solo: boolean): string {
  const closing = Copy.endgame.reveal.closing;
  return solo ? closing.solo : closing.room;
}
