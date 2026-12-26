// What Slop's screens say. `waitScreen` (packages/protocol) gives a key for what is true, and here each
// key gets its words from copy/slop.yaml.
import { wholeName } from "@crossy/protocol";
import type {
  SlopAsking,
  SlopPerson,
  SlopWait,
  WaitScreen,
} from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { crewName } from "../crews/words";
import { comes, sentences } from "../plan/say";
import type { WhyNot } from "./api";

const S = Copy.slop;

/** Curly quotes and apostrophes, as the rest of the page has. Only for showing what was typed. */
export const typeset = (words: string): string => words.replace(/'/g, "’");

export function nameOf(person: Pick<SlopPerson, "name"> | undefined): string {
  return wholeName(person?.name) ?? Copy.common.someone;
}
export const hostName = (wait: SlopWait): string =>
  nameOf(wait.people.find((person) => person.userId === wait.host));

/** What the crew is called that the puzzle is for, or null where that is only the one person. */
export const crewOf = ({ crew }: SlopWait, you: string): string | null =>
  crew !== null && crew.people.length > 1 ? crewName(crew, you) : null;

/** The line that says what is being done, or how it ended. */
export function sayLine(
  line: WaitScreen["line"],
  {
    wait,
    yours,
    tryNumber,
  }: {
    readonly wait: SlopWait;
    readonly yours: boolean;
    /** The try on the board. */
    readonly tryNumber: number | null;
  },
): string {
  switch (line) {
    case "ahead":
      return S.line.ahead({ count: wait.ask.ahead });
    case "finding":
      return S.line.finding;
    case "placing":
      return tryNumber === null
        ? S.line.placing
        : S.line.placingTry({ n: tryNumber });
    case "writing":
      return S.line.writing({ count: wait.ask.entries ?? 0 });
    case "checking":
      return S.line.checking;
    case "ready":
      return S.line.ready;
    case "stopped":
      return yours
        ? S.over.stoppedYou
        : S.over.stopped({ name: hostName(wait) });
    case "unfinished":
      return S.over.unfinished;
    case "noCrossword":
      return S.over.noCrossword;
    case "refused":
      return S.over.refused;
  }
}

const OVER: ReadonlySet<WaitScreen["line"]> = new Set<WaitScreen["line"]>([
  "stopped",
  "unfinished",
  "noCrossword",
  "refused",
]);
/** There is no puzzle, and none is being made. */
export const isOver = (line: WaitScreen["line"]): boolean => OVER.has(line);

/** What to do about there being no puzzle, or null where the buttons say so. */
export function sayOver(
  line: WaitScreen["line"],
  wait: SlopWait,
  yours: boolean,
): string | null {
  if (!yours) return S.over.friendBody({ name: hostName(wait) });
  if (line === "refused") return S.over.refusedBody;
  return line === "noCrossword" ? S.over.noCrosswordBody : null;
}

/** A time the server measured, to ten seconds, and to the minute from two minutes up. */
export function sayUsual(seconds: number): string {
  return seconds < 115
    ? S.time.seconds({ count: Math.max(10, Math.round(seconds / 10) * 10) })
    : S.time.minutes({ count: Math.round(seconds / 60) });
}

/** The person has had their puzzles, as an ask would be told, or null while they have not. */
export function fullAlready(
  asking: SlopAsking,
  now = Date.now(),
): WhyNot | null {
  const { nextAt } = asking;
  return nextAt !== null && Date.parse(nextAt) > now
    ? { why: "SLOP_DAY_FULL", body: { nextAt } }
    : null;
}

/** When they can ask again, by their own clock, with nothing said of how many are left. */
export function sayUntil(nextAt: string): string {
  const { day, time, date } = comes(nextAt);
  return sentences(
    day === "today"
      ? S.no.until.at({ time })
      : day === "tomorrow"
        ? S.no.until.tomorrow({ time })
        : S.no.until.on({ date }),
  );
}

/** Why nothing was asked, or why something else came to nothing. */
/** Why an ask came to nothing, or why there was no crew to ask for. */
export type Refused =
  WhyNot | { readonly why: "noCrew"; readonly said: string };

export function sayWhyNot(problem: Refused, forCrew = false): string {
  switch (problem.why) {
    case "noCrew":
      return problem.said;
    case "SLOP_WORDS":
      return S.no[problem.body.no ?? "characters"];
    case "SLOP_DAY_FULL":
      return problem.body.nextAt === undefined
        ? S.no.often
        : sayUntil(problem.body.nextAt);
    case "SLOP_BUSY":
      return S.no.busy;
    case "SLOP_CLOSED":
      return S.no.closed;
    case "FULL_ACCOUNT_REQUIRED":
      return S.no.guest;
    case "notOpen":
      return S.no.notOpen;
    case "CREW_NOT_FOUND":
      return S.no.crew;
    // A crew has a limit of its own.
    case "busy":
      return forCrew ? Copy.crews.newGame.tooMany : S.no.often;
    case "signedOut":
      return Copy.common.errors.unauthorized;
    case "offline":
      return Copy.common.errors.network;
    default:
      return Copy.common.errors.unknown;
  }
}

/** The words are too few for much of a puzzle. */
export const isVague = (words: string): boolean => {
  const typed = words.trim();
  return typed.length > 2 && typed.split(/\s+/).length < 3;
};
