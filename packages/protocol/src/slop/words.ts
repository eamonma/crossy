// What a person may type, and which answers a line would give away (PROTOCOL.md section 12e, "Words"),
// pinned by vectors/slop/words.json. Every line shown before a game passes through here, because a
// title is the one place in the wait where a letter of the puzzle could stand (INV-6).
import {
  isAlwaysDisallowedScalar,
  isZeroWidthScalar,
  COLLAPSIBLE_WHITESPACE,
} from "../display-name";
import { plain } from "../plain-letters";

/** In code points, which is what the database counts. */
export const SLOP_WORDS_MIN = 3;
export const SLOP_WORDS_MAX = 140;
export const SLOP_TITLE_MAX = 60;
export const SLOP_LINE_MAX = 200;

export type AskedWords =
  { readonly words: string } | { readonly no: "short" | "long" | "characters" };

const SPACES = new RegExp(`[\\t\\n\\r${COLLAPSIBLE_WHITESPACE}]+`, "g");

/** What somebody typed, in the one form it is kept in, or why it cannot be. */
export function askedWords(typed: string): AskedWords {
  const words = typed
    .normalize("NFC")
    .replace(SPACES, " ")
    .replace(/^ | $/g, "");
  const points = [...words].map((c) => c.codePointAt(0)!);
  if (points.some(isAlwaysDisallowedScalar)) return { no: "characters" };
  if (points.filter((p) => !isZeroWidthScalar(p)).length < SLOP_WORDS_MIN)
    return { no: "short" };
  return points.length > SLOP_WORDS_MAX ? { no: "long" } : { words };
}

/** The letters of each word of a line, as squares hold them. An apostrophe does not end a word. */
function lettersIn(line: string): string[] {
  return plain(line)
    .replace(/['’]/g, "")
    .replace(/[a-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 32))
    .split(/[^A-Z0-9]+/)
    .filter((word) => word !== "");
}

/** The answers of this many letters or more that a longer word gives away. CAT is in SCATTER by accident. */
const INSIDE = 5;

/** Whether two spellings are one word, or one word and its plural. */
function sameWord(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return (
    long === short ||
    long === `${short}S` ||
    long === `${short}ES` ||
    (short.endsWith("Y") && long === `${short.slice(0, -1)}IES`)
  );
}

/** Which of `answers`, in squares' letters, a line gives away. In the order they were given. */
export function answersGiven(
  line: string,
  answers: readonly string[],
): string[] {
  const words = lettersIn(line);
  const gives = (answer: string): boolean =>
    words.some((word, from) => {
      if (answer.length >= INSIDE && word.includes(answer)) return true;
      // Words side by side: "ice cream" gives ICECREAM.
      let run = "";
      for (let i = from; i < words.length; i += 1) {
        run += words[i]!;
        if (run.length > answer.length + 2) return false;
        if (sameWord(run, answer)) return true;
      }
      return false;
    });
  return answers.filter(gives);
}

/** What a line is shown as. `turned` says what Slop made of words it would not take as they were. */
export type SlopLine = "words" | "title" | "idea" | "turned";

/**
 * Whether a line may be shown beside a puzzle with these answers. Slop's own lines may give nothing
 * away. The words asked for may be in the grid once: a puzzle about a cat called Biscuit wants BISCUIT.
 */
export function linePasses(
  as: SlopLine,
  line: string,
  answers: readonly string[],
): boolean {
  const given = answersGiven(line, answers).length;
  if (as === "words") return given <= 1;
  const points = [...line].map((c) => c.codePointAt(0)!);
  const most = as === "title" ? SLOP_TITLE_MAX : SLOP_LINE_MAX;
  return (
    given === 0 &&
    line.trim() !== "" &&
    points.length <= most &&
    !points.some(isAlwaysDisallowedScalar)
  );
}
