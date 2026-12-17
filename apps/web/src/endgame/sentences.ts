// A pick's words (design/post-game/ENDGAME.md section 6). The server chooses the sentences and
// sends each as a catalog key with typed values. This module looks the key up, formats each
// value by its type and joins the sentences in order. It holds no branching by a pick's kind
// and applies no threshold: a device that finds itself choosing a sentence has left the
// contract.
//
// The table below is the whole of what this build can say: one row per key of
// vectors/endgame/sentence-keys.json, bound to its catalog accessor. TypeScript holds each
// row's argument names to the accessor's own (a renamed argument in copy/endgame.yaml fails
// typecheck here), and sentences.test.ts holds the names and types to the vector. A key that
// is not in the table is a key this build does not know, and its pick is unsaid: in the play it
// keeps its row and lights its squares with no sentence (`playPicks`), and in the list it has no
// item (`renderPicks`).
import { Copy } from "@crossy/copy/web";
import { formatMSS } from "../ui/analysisReadout";
import { richParts } from "../ui/richText";
import type { ClueRef, WirePick } from "./wire";

/** The value types of ENDGAME.md section 6.2. */
export type ValueType =
  "user" | "clue" | "duration" | "time" | "count" | "number";

type WordType = "user" | "clue" | "duration" | "time";
type DigitType = "count" | "number";

/** A message's arguments, each bound to the value types its declared catalog type admits: a
 * `number` argument takes a count or a number, a `string` argument takes the rest. */
type Types<A> = {
  readonly [K in keyof A]: A[K] extends number ? DigitType : WordType;
};

interface Sentence {
  readonly format: (args: Record<string, string | number>) => string;
  readonly types: Readonly<Record<string, ValueType>>;
}

function sentence<A>(format: (args: A) => string, types: Types<A>): Sentence {
  return {
    format: format as (args: Record<string, string | number>) => string,
    types,
  };
}

/** A message with no argument. */
function fixed(text: string): Sentence {
  return { format: () => text, types: {} };
}

const pick = Copy.endgame.pick;

const SENTENCES: Readonly<Record<string, Sentence>> = {
  "opening.square": sentence(pick.opening.square, {
    user: "user",
    clue: "clue",
  }),
  "opening.word": sentence(pick.opening.word, { clue: "clue", time: "time" }),
  "silence.gap": sentence(pick.silence.gap, { span: "duration" }),
  "silence.next": sentence(pick.silence.next, { user: "user", clue: "clue" }),
  "silence.nextFollowed": sentence(pick.silence.nextFollowed, {
    user: "user",
    clue: "clue",
    count: "count",
    window: "duration",
  }),
  "silence.erased": sentence(pick.silence.erased, {
    user: "user",
    clue: "clue",
  }),
  "silence.erasedFollowed": sentence(pick.silence.erasedFollowed, {
    user: "user",
    clue: "clue",
    count: "count",
    window: "duration",
  }),
  "noPlacement.gap": sentence(pick.noPlacement.gap, {
    span: "duration",
    count: "count",
  }),
  "noPlacement.next": sentence(pick.noPlacement.next, {
    user: "user",
    clue: "clue",
  }),
  "noPlacement.nextFollowed": sentence(pick.noPlacement.nextFollowed, {
    user: "user",
    clue: "clue",
    count: "count",
    window: "duration",
  }),
  "wrongLetter.stood": sentence(pick.wrongLetter.stood, {
    clue: "clue",
    span: "duration",
  }),
  "wrongLetter.passedReplaced": sentence(pick.wrongLetter.passedReplaced, {
    count: "count",
    user: "user",
  }),
  "wrongLetter.passedErased": sentence(pick.wrongLetter.passedErased, {
    count: "count",
    user: "user",
  }),
  "wrongLetter.replaced": sentence(pick.wrongLetter.replaced, {
    user: "user",
  }),
  "wrongLetter.erased": sentence(pick.wrongLetter.erased, { user: "user" }),
  "wrongLetter.passedReplacedPlain": sentence(
    pick.wrongLetter.passedReplacedPlain,
    { count: "count" },
  ),
  "wrongLetter.passedErasedPlain": sentence(
    pick.wrongLetter.passedErasedPlain,
    { count: "count" },
  ),
  "wrongLetter.replacedPlain": fixed(pick.wrongLetter.replacedPlain),
  "wrongLetter.erasedPlain": fixed(pick.wrongLetter.erasedPlain),
  "wrongLetter.finished": sentence(pick.wrongLetter.finished, {
    count: "count",
    window: "duration",
  }),
  "writtenOver.squares": sentence(pick.writtenOver.squares, {
    user: "user",
    count: "count",
  }),
  "writtenOver.squaresOf": sentence(pick.writtenOver.squaresOf, {
    user: "user",
    count: "count",
    owner: "user",
  }),
  "writtenOver.rightAgain": sentence(pick.writtenOver.rightAgain, {
    count: "count",
    span: "duration",
  }),
  "writtenOver.wrongFor": sentence(pick.writtenOver.wrongFor, {
    count: "count",
    span: "duration",
  }),
  traded: sentence(pick.traded, {
    first: "user",
    second: "user",
    count: "count",
    clue: "clue",
  }),
  "run.placed": sentence(pick.run.placed, {
    user: "user",
    count: "count",
    span: "duration",
  }),
  "run.finished": sentence(pick.run.finished, { count: "count" }),
  "check.called": sentence(pick.check.called, { user: "user", time: "time" }),
  "check.tally": sentence(pick.check.tally, {
    approvals: "number",
    electorate: "number",
  }),
  "check.plain": sentence(pick.check.plain, { time: "time" }),
  "check.marked": sentence(pick.check.marked, {
    count: "count",
    span: "duration",
  }),
  "vote.failed": fixed(pick.vote.failed),
  "vote.cancelled": fixed(pick.vote.cancelled),
  "sittingBreak.stopped": sentence(pick.sittingBreak.stopped, {
    span: "duration",
  }),
  "sittingBreak.first": sentence(pick.sittingBreak.first, {
    user: "user",
    sitting: "number",
  }),
  "sittingBreak.firstFollowed": sentence(pick.sittingBreak.firstFollowed, {
    user: "user",
    sitting: "number",
    count: "count",
    window: "duration",
  }),
  "finish.two": sentence(pick.finish.two, {
    user: "user",
    time: "time",
    first: "clue",
    second: "clue",
  }),
  "finish.one": sentence(pick.finish.one, {
    user: "user",
    time: "time",
    clue: "clue",
  }),
  "finish.plain": sentence(pick.finish.plain, {
    user: "user",
    clue: "clue",
    time: "time",
  }),
  "quiet.gap": sentence(pick.quiet.gap, { span: "duration" }),
  "quiet.typed": sentence(pick.quiet.typed, {
    count: "count",
    span: "duration",
  }),
  "quiet.next": sentence(pick.quiet.next, { user: "user", clue: "clue" }),
  "quiet.nextFollowed": sentence(pick.quiet.nextFollowed, {
    user: "user",
    count: "count",
    window: "duration",
  }),
  "quiet.beatTyped": sentence(pick.quiet.beatTyped, { span: "duration" }),
  "surge.squares": sentence(pick.surge.squares, {
    count: "count",
    span: "duration",
  }),
  "surge.everyone": sentence(pick.surge.everyone, { count: "count" }),
  "surge.pair": sentence(pick.surge.pair, { first: "user", second: "user" }),
  "surge.more": sentence(pick.surge.more, {
    first: "user",
    second: "user",
    count: "count",
  }),
  "manyHands.all": sentence(pick.manyHands.all, {
    clue: "clue",
    count: "count",
    span: "duration",
  }),
  "manyHands.both": sentence(pick.manyHands.both, {
    clue: "clue",
    span: "duration",
  }),
  "wiped.squares": sentence(pick.wiped.squares, {
    user: "user",
    count: "count",
  }),
  "wiped.squaresOf": sentence(pick.wiped.squaresOf, {
    user: "user",
    count: "count",
    owner: "user",
  }),
  "wiped.back": sentence(pick.wiped.back, { span: "duration" }),
  "wiped.beat": sentence(pick.wiped.beat, {
    user: "user",
    count: "count",
    span: "duration",
  }),
  "check.markedSquares": sentence(pick.check.markedSquares, { count: "count" }),
  "check.rightLater": sentence(pick.check.rightLater, {
    count: "count",
    span: "duration",
  }),
  "check.calledIt": sentence(pick.check.calledIt, { user: "user" }),
  "vote.down": fixed(pick.vote.down),
  "vote.off": fixed(pick.vote.off),
  "sittingBreak.back": sentence(pick.sittingBreak.back, { span: "duration" }),
  "sittingBreak.typedFirst": sentence(pick.sittingBreak.typedFirst, {
    user: "user",
  }),
  "finish.beat": sentence(pick.finish.beat, { user: "user" }),
  "finish.fullWrong": sentence(pick.finish.fullWrong, {
    time: "time",
    count: "count",
  }),
  "finish.lastAfter": sentence(pick.finish.lastAfter, {
    user: "user",
    span: "duration",
  }),
  "finish.twoHands": sentence(pick.finish.twoHands, {
    first: "user",
    second: "user",
    time: "time",
  }),
  "everyoneIn.all": sentence(pick.everyoneIn.all, { count: "count" }),
  "everyoneIn.late": sentence(pick.everyoneIn.late, {
    user: "user",
    time: "time",
  }),
  "halfway.time": sentence(pick.halfway.time, { time: "time" }),
  "longOne.squares": sentence(pick.longOne.squares, {
    clue: "clue",
    count: "count",
  }),
  "twoAtOnce.words": sentence(pick.twoAtOnce.words, {
    first: "clue",
    second: "clue",
  }),
  "toGo.squares": sentence(pick.toGo.squares, { count: "count" }),
};

/** Every key this build can say, with each argument's value type: the web's copy of
 * vectors/endgame/sentence-keys.json, for the test that holds the two equal. */
export const SENTENCE_KEYS: Readonly<
  Record<string, Readonly<Record<string, ValueType>>>
> = Object.fromEntries(
  Object.entries(SENTENCES).map(([key, s]) => [key, s.types]),
);

/** A moment on the solve clock as clock digits: `M:SS` under an hour, `H:MM:SS` from an hour,
 * floored to a second (ENDGAME.md section 6.2). */
export function clockDigits(seconds: number): string {
  return formatMSS(seconds);
}

/** A span as clock digits, floored to a second and never under `0:01`. */
export function spanDigits(seconds: number): string {
  return formatMSS(Math.max(1, Math.floor(seconds)));
}

/** One piece of a rendered sentence: text as it is, or a person, who is drawn as their display
 * name with their colour dot beside it. */
export type SentencePart =
  { readonly text: string } | { readonly user: string; readonly name: string };

/** A pick as the log holds it: the paragraph in pieces for drawing, the same paragraph as plain
 * text (for speech, and for the time it takes to read), and the words its sentences name. A pick
 * this build cannot say has none of them (`unsaid`). */
export interface RenderedPick {
  readonly pick: WirePick;
  readonly parts: readonly SentencePart[];
  readonly text: string;
  readonly clues: readonly ClueRef[];
  /** The first sentence as rendered: the one line a phone's strip says in play, and the words
   * the clock times its reading by (ENDGAME-SURFACE.md 2.8). Absent, the whole text. */
  readonly lead?: string;
}

type Formatted =
  | { readonly as: "words"; readonly text: string }
  | { readonly as: "digits"; readonly value: number }
  | { readonly as: "user"; readonly userId: string }
  | { readonly as: "clue"; readonly text: string; readonly clue: ClueRef };

const isSeconds = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x) && x >= 0;
const isWhole = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 0;

/** One typed value, formatted by its own type, or null when the type is unknown or the value
 * is not what the type says. */
function formatValue(raw: unknown): Formatted | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return null;
  const members = Object.entries(raw);
  // Exactly one member, whose name is the value's type.
  if (members.length !== 1) return null;
  const [type, value] = members[0] as [string, unknown];
  switch (type) {
    case "user":
      return typeof value === "string" ? { as: "user", userId: value } : null;
    case "clue": {
      if (typeof value !== "object" || value === null) return null;
      const { number, direction } = value as Record<string, unknown>;
      if (!isWhole(number)) return null;
      if (direction !== "across" && direction !== "down") return null;
      return {
        as: "clue",
        text: Copy.solve.clueName({ number, direction }),
        clue: { number, direction },
      };
    }
    case "duration":
      return isSeconds(value) ? { as: "words", text: spanDigits(value) } : null;
    case "time":
      return isSeconds(value)
        ? { as: "words", text: clockDigits(value) }
        : null;
    case "count":
    case "number":
      return isWhole(value) ? { as: "digits", value } : null;
    default:
      return null;
  }
}

const isDigitType = (type: ValueType): boolean =>
  type === "count" || type === "number";

/** Adjacent text pieces as one, so a paragraph is as few nodes as its names allow. */
function merged(parts: readonly SentencePart[]): SentencePart[] {
  const out: SentencePart[] = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if ("text" in part && last !== undefined && "text" in last)
      out[out.length - 1] = { text: last.text + part.text };
    else out.push(part);
  }
  return out;
}

/**
 * The pick's paragraph, or null when this build cannot say it: a key it does not know, a value
 * type it does not know, a value that is not what its type says, or an argument the message
 * declares and the sentence lacks. `kind` and `slot` are never read.
 *
 * `nameOf` resolves a person to their display name, or null for someone the roster no longer
 * holds, who is named with `analysis.unknownSolver`. The viewer is named like everyone else.
 */
export function renderPick(
  wire: WirePick,
  nameOf: (userId: string) => string | null,
): RenderedPick | null {
  if (wire.sentences.length === 0) return null;
  const clues: ClueRef[] = [];
  let parts: SentencePart[] = [];
  let lead = "";

  for (const [index, wireSentence] of wire.sentences.entries()) {
    const known = Object.hasOwn(SENTENCES, wireSentence.key)
      ? SENTENCES[wireSentence.key]
      : undefined;
    if (known === undefined) return null;

    const args: Record<string, string | number> = {};
    const people = new Map<string, string>();
    for (const [name, type] of Object.entries(known.types)) {
      if (!Object.hasOwn(wireSentence.args, name)) return null;
      const value = formatValue(wireSentence.args[name]);
      if (value === null) return null;
      // A message that prints or selects on a number cannot take words, nor the other way.
      if ((value.as === "digits") !== isDigitType(type)) return null;
      if (value.as === "digits") args[name] = value.value;
      else if (value.as === "user") people.set(name, value.userId);
      else {
        args[name] = value.text;
        if (value.as === "clue") clues.push(value.clue);
      }
    }

    // The message is split at its people, so the translator owns the word order and a name
    // never passes through the format (richText.ts).
    const split = richParts(
      (markers: Record<string, string>) =>
        known.format({ ...args, ...markers }),
      [...people.keys()],
    );
    const sentenceParts: SentencePart[] = split.map((part) => {
      if ("text" in part) return part;
      const userId = people.get(part.arg) as string;
      return {
        user: userId,
        name: nameOf(userId) ?? Copy.analysis.unknownSolver,
      };
    });

    if (index === 0) lead = plain(sentenceParts);
    // Sentences join through a catalog key, so a language that sets no space between
    // sentences can say so.
    parts =
      index === 0
        ? sentenceParts
        : richParts(Copy.endgame.sentenceJoin, ["before", "after"]).flatMap(
            (part): SentencePart[] =>
              "text" in part
                ? [part]
                : part.arg === "before"
                  ? parts
                  : sentenceParts,
          );
  }

  const paragraph = merged(parts);
  return { pick: wire, parts: paragraph, text: plain(paragraph), clues, lead };
}

/** The pieces as plain text, each person by name. */
const plain = (parts: readonly SentencePart[]): string =>
  parts.map((p) => ("text" in p ? p.text : p.name)).join("");

/** The picks this build can say, in the order sent: the list's items, where a pick with no words
 * has nothing to show. The play keeps every pick (`playPicks`). */
export function renderPicks(
  picks: readonly WirePick[],
  nameOf: (userId: string) => string | null,
): RenderedPick[] {
  return picks.flatMap((pick) => {
    const rendered = renderPick(pick, nameOf);
    return rendered === null ? [] : [rendered];
  });
}

/** A pick this build cannot say, as the play holds it: its moment and its squares, and no
 * sentence. Nothing stands in for the words: no placeholder, no kind read to guess them. */
export function unsaid(wire: WirePick): RenderedPick {
  return { pick: wire, parts: [], text: "", clues: [] };
}

/** Whether this build had words for the pick. */
export const isSaid = (pick: RenderedPick): boolean => pick.text !== "";

/** Every pick the server sent, in the order sent, for the play's rows: what this build can say,
 * and the rest unsaid. A row for every pick keeps the log's index the same on every build
 * (vectors/endgame/log-rows.json). */
export function playPicks(
  picks: readonly WirePick[],
  nameOf: (userId: string) => string | null,
): RenderedPick[] {
  return picks.map((pick) => renderPick(pick, nameOf) ?? unsaid(pick));
}
