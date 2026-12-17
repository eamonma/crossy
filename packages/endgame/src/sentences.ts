// The sentences of a pick (design/post-game/ENDGAME.md section 6; the
// vectors/endgame/sentences.json and sentence-keys.json families). The server chooses what is
// said: a pick yields sentences in order, each a catalog key and typed values. A device looks
// the key up in its copy catalog and formats the values. It holds no branching by kind and
// applies no threshold, because which sentence applies is a rule, and a rule decided on three
// devices is decided three ways.
//
// Nothing here is tuned. Every choice between two sentences reads a stored fact of the pick
// (`erased`, a null `followed`, `stayedWrong`, a zero count, a null `vote`, an electorate of
// one), never a threshold: the floors were applied when the pick was chosen. So a stored
// room reads the same after a retune, and wording can improve without re-picking, because
// sentences are derived on read and never stored.
//
// Version 3 (section 5.8) gives every pick a tier and a voice of its own. A pick stored before
// it has no `tier` and reads exactly as it did. A version 3 pick reads in the room's voice: a
// full moment in a sentence or two, a beat in one short line. Every pick also has a short form,
// `shortLine`, one sentence a screen can say in a glance; a beat's sentences are its short form.
//
// INV-6: a value is a user id, a clue, seconds or a whole number. Never a letter, never a
// formatted string. Section 6.1's rule that a wrong-letter sentence never names who typed it
// holds by construction: the pick has no field for the typist (pick.ts).

import { secondsBetween } from "./clock";
import type {
  EndgamePick,
  FirstLetterPick,
  FirstSquarePick,
  FullNotDonePick,
  LastSquarePick,
  TwoHandsPick,
} from "./pick";
import type { ClueRef } from "./play-log";

/** The six value types (section 6.2). */
export type ValueType =
  "user" | "clue" | "duration" | "time" | "count" | "number";

/**
 * One typed value: an object with exactly one member, whose name is its type.
 *
 * - `user`: a person, by id. The device renders the display name with its colour dot.
 * - `clue`: a word. The device renders "17 Across".
 * - `duration`: a span, in seconds, unrounded. The device renders clock digits.
 * - `time`: a moment on the solve clock, in seconds, unrounded.
 * - `count`: a whole number that selects the message's plural form. At most one a sentence.
 * - `number`: a whole number that selects nothing: a sitting's ordinal, a vote's tally.
 */
export type SentenceValue =
  | { readonly user: string }
  | { readonly clue: ClueRef }
  | { readonly duration: number }
  | { readonly time: number }
  | { readonly count: number }
  | { readonly number: number };

/**
 * Every key `sentences` can emit, with the name and the value type of each argument: the
 * keys of section 6.3. A key is the catalog key after `endgame.pick.`, and it travels as is.
 *
 * This table is contract. vectors/endgame/sentence-keys.json is its authority, a test holds
 * the two equal, and the catalog's own test holds copy/endgame.yaml to the vector. A key in
 * use is never renamed or removed; a new sentence is a new key, added to the vector first. A
 * key the picker stops emitting leaves this table and stays in the vector marked `retired`,
 * and the catalog and every device keep it until no shipped device reads it: `opening.word`,
 * the first word finished, since version 2.
 *
 * The break's keys are `sittingBreak.*`: a key is an accessor path on every platform, and
 * `break` is a reserved word in Swift and Kotlin.
 */
export const SENTENCE_KEYS = {
  "opening.square": { user: "user", clue: "clue" },
  "silence.gap": { span: "duration" },
  "silence.next": { user: "user", clue: "clue" },
  "silence.nextFollowed": {
    user: "user",
    clue: "clue",
    count: "count",
    window: "duration",
  },
  "silence.erased": { user: "user", clue: "clue" },
  "silence.erasedFollowed": {
    user: "user",
    clue: "clue",
    count: "count",
    window: "duration",
  },
  "noPlacement.gap": { span: "duration", count: "count" },
  "noPlacement.next": { user: "user", clue: "clue" },
  "noPlacement.nextFollowed": {
    user: "user",
    clue: "clue",
    count: "count",
    window: "duration",
  },
  "wrongLetter.stood": { clue: "clue", span: "duration" },
  "wrongLetter.passedReplaced": { count: "count", user: "user" },
  "wrongLetter.passedErased": { count: "count", user: "user" },
  "wrongLetter.replaced": { user: "user" },
  "wrongLetter.erased": { user: "user" },
  "wrongLetter.passedReplacedPlain": { count: "count" },
  "wrongLetter.passedErasedPlain": { count: "count" },
  "wrongLetter.replacedPlain": {},
  "wrongLetter.erasedPlain": {},
  "wrongLetter.finished": { count: "count", window: "duration" },
  "writtenOver.squares": { user: "user", count: "count" },
  "writtenOver.squaresOf": { user: "user", count: "count", owner: "user" },
  "writtenOver.rightAgain": { count: "count", span: "duration" },
  "writtenOver.wrongFor": { count: "count", span: "duration" },
  traded: { first: "user", second: "user", count: "count", clue: "clue" },
  "run.placed": { user: "user", count: "count", span: "duration" },
  "run.finished": { count: "count" },
  "check.called": { user: "user", time: "time" },
  "check.tally": { approvals: "number", electorate: "number" },
  "check.plain": { time: "time" },
  "check.marked": { count: "count", span: "duration" },
  "vote.failed": {},
  "vote.cancelled": {},
  "sittingBreak.stopped": { span: "duration" },
  "sittingBreak.first": { user: "user", sitting: "number" },
  "sittingBreak.firstFollowed": {
    user: "user",
    sitting: "number",
    count: "count",
    window: "duration",
  },
  "finish.two": { user: "user", time: "time", first: "clue", second: "clue" },
  "finish.one": { user: "user", time: "time", clue: "clue" },
  "finish.plain": { user: "user", clue: "clue", time: "time" },
  // Version 3 (section 5.8).
  "quiet.gap": { span: "duration" },
  "quiet.typed": { count: "count", span: "duration" },
  "quiet.next": { user: "user", clue: "clue" },
  "quiet.nextFollowed": { user: "user", count: "count", window: "duration" },
  "quiet.beatTyped": { span: "duration" },
  "surge.squares": { count: "count", span: "duration" },
  "surge.everyone": { count: "count" },
  "surge.pair": { first: "user", second: "user" },
  "surge.more": { first: "user", second: "user", count: "count" },
  "manyHands.all": { clue: "clue", count: "count", span: "duration" },
  "manyHands.both": { clue: "clue", span: "duration" },
  "wiped.squares": { user: "user", count: "count" },
  "wiped.squaresOf": { user: "user", count: "count", owner: "user" },
  "wiped.back": { span: "duration" },
  "wiped.beat": { user: "user", count: "count", span: "duration" },
  "check.markedSquares": { count: "count" },
  "check.rightLater": { count: "count", span: "duration" },
  "check.calledIt": { user: "user" },
  "vote.down": {},
  "vote.off": {},
  "sittingBreak.back": { span: "duration" },
  "sittingBreak.typedFirst": { user: "user" },
  "finish.beat": { user: "user" },
  "finish.fullWrong": { time: "time", count: "count" },
  "finish.lastAfter": { user: "user", span: "duration" },
  "finish.twoHands": { first: "user", second: "user", time: "time" },
  "everyoneIn.all": { count: "count" },
  "everyoneIn.late": { user: "user", time: "time" },
  "halfway.time": { time: "time" },
  "longOne.squares": { clue: "clue", count: "count" },
  "twoAtOnce.words": { first: "clue", second: "clue" },
  "toGo.squares": { count: "count" },
} as const satisfies Record<string, Record<string, ValueType>>;

export type SentenceKey = keyof typeof SENTENCE_KEYS;

/** One sentence on the wire: a key and one typed value for each of its arguments. */
export interface Sentence {
  readonly key: SentenceKey;
  readonly args: Readonly<Record<string, SentenceValue>>;
}

/** The value of one type. */
type ValueOf<T extends ValueType> = Extract<
  SentenceValue,
  Readonly<Record<T, unknown>>
>;

/** A key's arguments, exactly: each of its names, with a value of that name's type. */
type ArgsOf<K extends SentenceKey> = {
  readonly [A in keyof (typeof SENTENCE_KEYS)[K]]: ValueOf<
    (typeof SENTENCE_KEYS)[K][A] & ValueType
  >;
};

/**
 * Build one sentence. The types hold it to the key table: an unknown key, a missing or extra
 * argument, or a value of the wrong type does not compile.
 */
function say<K extends SentenceKey>(key: K, args: ArgsOf<K>): Sentence {
  return { key, args };
}

const user = (userId: string): ValueOf<"user"> => ({ user: userId });
const clue = (ref: ClueRef): ValueOf<"clue"> => ({
  clue: { number: ref.number, direction: ref.direction },
});
const duration = (seconds: number): ValueOf<"duration"> => ({
  duration: seconds,
});
const time = (seconds: number): ValueOf<"time"> => ({ time: seconds });
const count = (n: number): ValueOf<"count"> => ({ count: n });
const ordinal = (n: number): ValueOf<"number"> => ({ number: n });

/**
 * The sentences a pick yields, in order (section 6.4).
 *
 * `windowSeconds` is the consequence window the picks were chosen with (WINDOW, section
 * 5.7). It is stored once beside a room's picks, not inside each pick, and a sentence that
 * states a window carries it as a `duration`. The opening and the finish state none, so they
 * take none. Every other kind requires it.
 */
export function sentences(pick: WindowlessPick): Sentence[];
export function sentences(pick: EndgamePick, windowSeconds: number): Sentence[];
export function sentences(
  pick: EndgamePick,
  windowSeconds?: number,
): Sentence[] {
  const window = needsWindow(pick, windowSeconds);
  if (pick.tier === "beat") return [short(pick, window)];
  if (pick.tier === "full") {
    const said = full(pick, window);
    if (said !== null) return said;
  }
  return stored(pick, window);
}

/** The kinds that state no window and take none: the opening and the finish. */
type WindowlessPick =
  | FirstLetterPick
  | FirstSquarePick
  | LastSquarePick
  | FullNotDonePick
  | TwoHandsPick;

/**
 * A pick's short form: one sentence a screen can say at a glance (section 5.8). A beat says it
 * and nothing else. A pick stored before version 3 has none of its own, so its first sentence
 * stands in.
 */
export function shortLine(pick: WindowlessPick): Sentence;
export function shortLine(pick: EndgamePick, windowSeconds: number): Sentence;
export function shortLine(pick: EndgamePick, windowSeconds?: number): Sentence {
  const window = needsWindow(pick, windowSeconds);
  if (pick.tier === undefined) return stored(pick, window)[0]!;
  return short(pick, window);
}

type Window = () => ValueOf<"duration">;

/** The window as a value, and the rule that every kind but the opening and the finish needs it. */
function needsWindow(pick: EndgamePick, windowSeconds?: number): Window {
  const window = (): ValueOf<"duration"> => {
    if (windowSeconds === undefined) {
      throw new TypeError(
        `sentences: a ${pick.kind} pick can state a window and needs windowSeconds`,
      );
    }
    return duration(windowSeconds);
  };
  // Required for every other kind, whether or not this pick's facts state a consequence, so
  // a caller cannot depend on which picks happen to.
  if (
    pick.kind !== "first-letter" &&
    pick.kind !== "first-square" &&
    pick.kind !== "last-square" &&
    pick.kind !== "full-not-done" &&
    pick.kind !== "two-hands"
  )
    window();
  return window;
}

/** A span the pick does not store: its stored start to its stored landing. */
const spanOf = (pick: EndgamePick): ValueOf<"duration"> =>
  duration(secondsBetween(pick.fromSeconds, pick.atSeconds));

/** Version 3's one line for a pick of any kind (section 5.8). */
function short(pick: EndgamePick, window: Window): Sentence {
  switch (pick.kind) {
    case "first-letter":
    case "first-square":
      return say("opening.square", {
        user: user(pick.userId),
        clue: clue(pick.clue),
      });
    case "silence":
      return say("quiet.gap", { span: duration(pick.gapSeconds) });
    case "no-placement":
      return say("quiet.beatTyped", { span: duration(pick.gapSeconds) });
    case "wrong-letter":
      // Names nobody: not who typed it, and not who replaced it either.
      return say("wrongLetter.stood", {
        clue: clue(pick.clue),
        span: duration(pick.stoodSeconds),
      });
    case "written-over":
      // A go that stayed wrong is no wiped and back; it keeps its version 2 line.
      if (pick.stayedWrong) return stored(pick, window)[0]!;
      return say("wiped.beat", {
        user: user(pick.userId),
        count: count(pick.count),
        span: duration(pick.restoredSeconds),
      });
    case "traded":
    case "run":
      return stored(pick, window)[0]!;
    case "surge":
      return say("surge.squares", {
        count: count(pick.count),
        span: spanOf(pick),
      });
    case "many-hands":
      return pick.count === 2
        ? say("manyHands.both", { clue: clue(pick.clue), span: spanOf(pick) })
        : say("manyHands.all", {
            clue: clue(pick.clue),
            count: count(pick.count),
            span: spanOf(pick),
          });
    case "check":
      return say("check.markedSquares", { count: count(pick.marked) });
    case "vote":
      return pick.outcome === "failed"
        ? say("vote.down", {})
        : say("vote.off", {});
    case "break":
      return say("sittingBreak.back", { span: duration(pick.gapSeconds) });
    case "last-square":
    case "full-not-done":
    case "two-hands":
      return say("finish.beat", { user: user(pick.userId) });
    case "everyone-in":
      return pick.late
        ? say("everyoneIn.late", {
            user: user(pick.userId),
            time: time(pick.atSeconds),
          })
        : say("everyoneIn.all", { count: count(pick.count) });
    case "halfway":
      return say("halfway.time", { time: time(pick.atSeconds) });
    case "long-one":
      return say("longOne.squares", {
        clue: clue(pick.clue),
        count: count(pick.count),
      });
    case "two-at-once":
      return say("twoAtOnce.words", {
        first: clue(pick.clues[0]),
        second: clue(pick.clues[1]),
      });
    case "ten-to-go":
      return say("toGo.squares", { count: count(pick.count) });
    default: {
      const unknown: never = pick;
      return unknown;
    }
  }
}

/**
 * Version 3's full moment, in the room's voice: the verb the room would use, one count, and the
 * lit squares for the rest. Null for a kind whose full sentences are version 2's.
 */
function full(pick: EndgamePick, window: Window): Sentence[] | null {
  switch (pick.kind) {
    case "silence":
    case "no-placement": {
      const head =
        pick.kind === "silence"
          ? say("quiet.gap", { span: duration(pick.gapSeconds) })
          : say("quiet.typed", {
              count: count(pick.typed),
              span: duration(pick.gapSeconds),
            });
      return [
        head,
        pick.followed === null
          ? say("quiet.next", {
              user: user(pick.userId),
              clue: clue(pick.clue),
            })
          : say("quiet.nextFollowed", {
              user: user(pick.userId),
              count: count(pick.followed),
              window: window(),
            }),
      ];
    }
    case "run":
      // One line: the words it finished are the board's to show.
      return [stored(pick, window)[0]!];
    case "surge": {
      const out = [short(pick, window)];
      const [first, second] = pick.userIds;
      if (pick.everyone && pick.userIds.length >= 3) {
        out.push(say("surge.everyone", { count: count(pick.userIds.length) }));
      } else if (first !== undefined && second !== undefined) {
        out.push(
          pick.userIds.length === 2
            ? say("surge.pair", { first: user(first), second: user(second) })
            : say("surge.more", {
                first: user(first),
                second: user(second),
                count: count(pick.userIds.length - 2),
              }),
        );
      }
      return out;
    }
    case "many-hands":
      return [short(pick, window)];
    case "written-over": {
      if (pick.stayedWrong) return null;
      const squares = count(pick.count);
      return [
        pick.ownerId === null
          ? say("wiped.squares", { user: user(pick.userId), count: squares })
          : say("wiped.squaresOf", {
              user: user(pick.userId),
              count: squares,
              owner: user(pick.ownerId),
            }),
        say("wiped.back", { span: duration(pick.restoredSeconds) }),
      ];
    }
    case "check": {
      const out = [short(pick, window)];
      if (pick.marked > 0) {
        out.push(
          say("check.rightLater", {
            count: count(pick.marked),
            span: duration(pick.clearedSeconds),
          }),
        );
      }
      // A vote of two or more had a caller; a check without one names nobody.
      if (pick.vote !== null && pick.vote.electorate >= 2) {
        out.push(say("check.calledIt", { user: user(pick.userId) }));
      }
      return out;
    }
    case "break":
      return [
        short(pick, window),
        say("sittingBreak.typedFirst", { user: user(pick.userId) }),
      ];
    case "full-not-done":
      return [
        say("finish.fullWrong", {
          time: time(pick.fullSeconds),
          count: count(pick.wrong),
        }),
        say("finish.lastAfter", {
          user: user(pick.userId),
          span: duration(secondsBetween(pick.fullSeconds, pick.atSeconds)),
        }),
      ];
    case "two-hands":
      return [
        say("finish.twoHands", {
          first: user(pick.otherId),
          second: user(pick.userId),
          time: time(pick.atSeconds),
        }),
      ];
    case "first-letter":
    case "first-square":
    case "vote":
    case "everyone-in":
    case "halfway":
    case "long-one":
    case "two-at-once":
    case "ten-to-go":
      // One line in either tier.
      return [short(pick, window)];
    case "wrong-letter":
    case "traded":
    case "last-square":
      return null;
    default: {
      const unknown: never = pick;
      return unknown;
    }
  }
}

/** The sentences of a pick as versions 1 and 2 said them (section 6.4). */
function stored(pick: EndgamePick, window: Window): Sentence[] {
  switch (pick.kind) {
    // The opening: who typed the first letter, and its square's word. Since version 2 that is
    // the first letter, right or wrong, in the wording the owner approved for both; the
    // sentence says nothing about whether the letter was right, so it is not a sentence about
    // a wrong letter (section 6.1).
    //
    // Version 1's opening, as a room it chose stores it, is the first placement, and takes the
    // same sentence. Its stored `firstWord` is not said: the first-word sentence went with
    // ruling 25, and sentences are derived on read, so a stored room loses it without being
    // picked again.
    case "first-letter":
    case "first-square":
      return [
        say("opening.square", {
          user: user(pick.userId),
          clue: clue(pick.clue),
        }),
      ];

    case "silence": {
      const next = { user: user(pick.userId), clue: clue(pick.clue) };
      const gap = say("silence.gap", { span: duration(pick.gapSeconds) });
      if (pick.followed === null) {
        return [
          gap,
          pick.erased ? say("silence.erased", next) : say("silence.next", next),
        ];
      }
      const followed = {
        ...next,
        count: count(pick.followed),
        window: window(),
      };
      return [
        gap,
        pick.erased
          ? say("silence.erasedFollowed", followed)
          : say("silence.nextFollowed", followed),
      ];
    }

    case "no-placement": {
      const next = { user: user(pick.userId), clue: clue(pick.clue) };
      return [
        say("noPlacement.gap", {
          span: duration(pick.gapSeconds),
          count: count(pick.typed),
        }),
        pick.followed === null
          ? say("noPlacement.next", next)
          : say("noPlacement.nextFollowed", {
              ...next,
              count: count(pick.followed),
              window: window(),
            }),
      ];
    }

    case "wrong-letter": {
      const out = [
        say("wrongLetter.stood", {
          clue: clue(pick.clue),
          span: duration(pick.stoodSeconds),
        }),
      ];
      if (pick.userId === null) {
        // The typist fixed their own letter, so naming who fixed it would name who typed
        // it. The nameless forms credit nobody, and this pick has no user value at all.
        if (pick.passes > 0) {
          const passed = { count: count(pick.passes) };
          out.push(
            pick.erased
              ? say("wrongLetter.passedErasedPlain", passed)
              : say("wrongLetter.passedReplacedPlain", passed),
          );
        } else {
          out.push(
            pick.erased
              ? say("wrongLetter.erasedPlain", {})
              : say("wrongLetter.replacedPlain", {}),
          );
        }
      } else {
        // Someone else replaced or erased it. Who typed it is not in the pick.
        const by = user(pick.userId);
        if (pick.passes > 0) {
          const passed = { count: count(pick.passes), user: by };
          out.push(
            pick.erased
              ? say("wrongLetter.passedErased", passed)
              : say("wrongLetter.passedReplaced", passed),
          );
        } else {
          out.push(
            pick.erased
              ? say("wrongLetter.erased", { user: by })
              : say("wrongLetter.replaced", { user: by }),
          );
        }
      }
      if (pick.wordsFinished > 0) {
        out.push(
          say("wrongLetter.finished", {
            count: count(pick.wordsFinished),
            window: window(),
          }),
        );
      }
      return out;
    }

    case "written-over": {
      // Both sentences carry the one count, the distinct squares written over, so the
      // second agrees with the first: "It" after one square, "They" after more.
      const squares = count(pick.count);
      const span = { count: squares, span: duration(pick.restoredSeconds) };
      return [
        pick.ownerId === null
          ? say("writtenOver.squares", {
              user: user(pick.userId),
              count: squares,
            })
          : say("writtenOver.squaresOf", {
              user: user(pick.userId),
              count: squares,
              owner: user(pick.ownerId),
            }),
        // The stored flag, not the span against a floor.
        pick.stayedWrong
          ? say("writtenOver.wrongFor", span)
          : say("writtenOver.rightAgain", span),
      ];
    }

    case "traded":
      return [
        say("traded", {
          first: user(pick.userIds[0]),
          second: user(pick.userIds[1]),
          count: count(pick.count),
          clue: clue(pick.clue),
        }),
      ];

    case "run": {
      const out = [
        say("run.placed", {
          user: user(pick.userId),
          count: count(pick.count),
          // A run's length is not a stored fact: it is its first placement to its last.
          span: duration(secondsBetween(pick.fromSeconds, pick.atSeconds)),
        }),
      ];
      if (pick.wordsFinished > 0) {
        out.push(say("run.finished", { count: count(pick.wordsFinished) }));
      }
      return out;
    }

    case "check": {
      // A tally of one person is no tally: an electorate of one reads as a check with no
      // vote (section 5.5, row 9).
      const out =
        pick.vote !== null && pick.vote.electorate >= 2
          ? [
              say("check.called", {
                user: user(pick.userId),
                // When the vote opened, where the pick begins.
                time: time(pick.fromSeconds),
              }),
              say("check.tally", {
                approvals: ordinal(pick.vote.approvals),
                electorate: ordinal(pick.vote.electorate),
              }),
            ]
          : [say("check.plain", { time: time(pick.atSeconds) })];
      // A check that marked nothing has no consequence to state.
      if (pick.marked > 0) {
        out.push(
          say("check.marked", {
            count: count(pick.marked),
            span: duration(pick.clearedSeconds),
          }),
        );
      }
      return out;
    }

    case "vote":
      return [
        say("check.called", {
          user: user(pick.userId),
          time: time(pick.calledSeconds),
        }),
        say("check.tally", {
          approvals: ordinal(pick.approvals),
          electorate: ordinal(pick.electorate),
        }),
        pick.outcome === "failed"
          ? say("vote.failed", {})
          : say("vote.cancelled", {}),
      ];

    case "break": {
      const first = {
        user: user(pick.userId),
        sitting: ordinal(pick.sitting),
      };
      return [
        say("sittingBreak.stopped", { span: duration(pick.gapSeconds) }),
        pick.followed === null
          ? say("sittingBreak.first", first)
          : say("sittingBreak.firstFollowed", {
              ...first,
              count: count(pick.followed),
              window: window(),
            }),
      ];
    }

    case "last-square": {
      const by = user(pick.userId);
      const at = time(pick.atSeconds);
      const [first, second] = pick.finished;
      if (first !== undefined && second !== undefined) {
        return [
          say("finish.two", {
            user: by,
            time: at,
            first: clue(first),
            second: clue(second),
          }),
        ];
      }
      if (first !== undefined) {
        return [say("finish.one", { user: by, time: at, clue: clue(first) })];
      }
      // No word finished for the first time: the square is placed in its own word.
      return [
        say("finish.plain", { user: by, clue: clue(pick.clue), time: at }),
      ];
    }

    // Version 3's kinds have no earlier voice: a full moment's.
    default:
      return full(pick, window) ?? [short(pick, window)];
  }
}
