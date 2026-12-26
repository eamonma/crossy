// What everyone was like, read and said (design/post-game/PERSONALITIES.md; PROTOCOL.md section 12,
// the `personalities` of GET /games/{id}/picks). The server chooses each one and sends its name and
// its counted line as keys under `personality.` with typed values, as it sends a title's, so the
// values are formatted by the titles' own reader. Nobody's words are chosen here from their `kind`,
// and somebody this build cannot say whole is left out.
//
// The table is the whole of what this build can say. TypeScript holds each row's arguments to its
// accessor, and reader.test.ts holds the keys and types to the vector.
import { Copy } from "@crossy/copy/web";
import { message, named, readLine, sayWith } from "../titles/reader";
import type { Message, TitleLine, TitleValueType } from "../titles/reader";

/** One person's, as sent. */
export interface WirePersonality {
  readonly userId: string;
  readonly name: TitleLine;
  readonly line: TitleLine;
}

/** One person's, in this build's words: "a wanderer", and the line under it. */
export interface SaidPersonality {
  readonly userId: string;
  readonly name: string;
  readonly line: string;
}

const p = Copy.personality;
const counted = { count: "count", amount: "numeral" } as const;
const part = { part: "number", count: "count" } as const;
const whole = { count: "count" } as const;

const MESSAGES: Readonly<Record<string, Message>> = {
  "steadyHand.name": named(p.steadyHand.name),
  "steadyHand.line": message(p.steadyHand.line, counted),
  "regular.name": named(p.regular.name),
  "regular.line": message(p.regular.line, counted),
  "regular.lineBoth": named(p.regular.lineBoth),
  "cameo.name": named(p.cameo.name),
  "cameo.line": message(p.cameo.line, { ...counted, clue: "clue" }),
  "metronome.name": named(p.metronome.name),
  "metronome.line": message(p.metronome.line, counted),
  "homebody.name": named(p.homebody.name),
  "homebody.line": message(p.homebody.line, part),
  "homebody.lineAll": message(p.homebody.lineAll, whole),
  "workhorse.name": named(p.workhorse.name),
  "workhorse.line": message(p.workhorse.line, counted),
  "lateBloomer.name": named(p.lateBloomer.name),
  "lateBloomer.line": message(p.lateBloomer.line, part),
  "lateBloomer.lineAll": message(p.lateBloomer.lineAll, whole),
  "earlyBird.name": named(p.earlyBird.name),
  "earlyBird.line": message(p.earlyBird.line, part),
  "earlyBird.lineAll": message(p.earlyBird.lineAll, whole),
  "openingAct.name": named(p.openingAct.name),
  "openingAct.line": message(p.openingAct.line, counted),
  "wanderer.name": named(p.wanderer.name),
  "wanderer.line": message(p.wanderer.line, part),
  "wanderer.lineAll": named(p.wanderer.lineAll),
  "meddler.name": named(p.meddler.name),
  "meddler.line": message(p.meddler.line, counted),
  "topBilling.name": named(p.topBilling.name),
  "topBilling.line": message(p.topBilling.line, counted),
  "scribbler.name": named(p.scribbler.name),
  "scribbler.line": message(p.scribbler.line, counted),
  "allRounder.name": named(p.allRounder.name),
  "allRounder.line": message(p.allRounder.line, counted),
};

/** Every key this build can say, with each argument's value type, for the test that holds them to
 * vectors/endgame/personalities/keys.json. */
export const PERSONALITY_KEYS: Readonly<
  Record<string, Readonly<Record<string, TitleValueType>>>
> = Object.fromEntries(
  Object.entries(MESSAGES).map(([key, m]) => [key, m.types]),
);

/** The personalities of a picks body, in the order sent. None for a body without them (an older
 * server), and someone who is not of the contract's shape is left out. */
export function readPersonalities(body: unknown): WirePersonality[] {
  const list = (body as { personalities?: unknown } | null)?.personalities;
  if (!Array.isArray(list)) return [];
  return (list as unknown[]).flatMap((raw) => {
    if (typeof raw !== "object" || raw === null) return [];
    const { userId, name, line } = raw as Record<string, unknown>;
    const said = { name: readLine(name), line: readLine(line) };
    return typeof userId === "string" &&
      said.name !== null &&
      said.line !== null
      ? [{ userId, name: said.name, line: said.line }]
      : [];
  });
}

/** Everyone this build can say, in the order sent. */
export function sayPersonalities(
  people: readonly WirePersonality[],
): SaidPersonality[] {
  return people.flatMap(({ userId, name, line }) => {
    const said = {
      name: sayWith(MESSAGES, name),
      line: sayWith(MESSAGES, line),
    };
    return said.name === null || said.line === null
      ? []
      : [{ userId, name: said.name, line: said.line }];
  });
}
