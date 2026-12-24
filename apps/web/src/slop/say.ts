// What Slop's screens say. `waitScreen` (packages/protocol) gives a key for what is true, and here each
// key gets its words from copy/slop.yaml.
import { firstName } from "@crossy/protocol";
import type {
  SlopAsking,
  SlopPerson,
  SlopWait,
  WaitScreen,
} from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { WhyNot } from "./api";

const S = Copy.slop;

/** Curly quotes and apostrophes, as the rest of the page has. Only for showing what was typed. */
export const typeset = (words: string): string => words.replace(/'/g, "’");

export function nameOf(person: Pick<SlopPerson, "name"> | undefined): string {
  return firstName(person?.name ?? null) ?? Copy.crews.someone;
}
export const hostName = (wait: SlopWait): string =>
  nameOf(wait.people.find((person) => person.userId === wait.host));

/** As the room's facts credit the puzzle. */
export const fullName = (wait: SlopWait): string =>
  wait.people.find((person) => person.userId === wait.host)?.name?.trim() ||
  Copy.crews.someone;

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
  asking: SlopAsking | null,
  now = Date.now(),
): WhyNot | null {
  const nextAt = asking?.nextAt ?? null;
  return nextAt !== null && Date.parse(nextAt) > now
    ? { why: "SLOP_DAY_FULL", body: { nextAt } }
    : null;
}

/** When they can ask again, by their own clock. To the minute after, so at that minute it is true. */
function sayAgain(nextAt: string, now = Date.now()): string {
  const at = new Date(Math.ceil(Date.parse(nextAt) / 60_000) * 60_000);
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
  return at.toDateString() === new Date(now).toDateString()
    ? S.no.dayFull({ time })
    : S.no.dayFullTomorrow({ time });
}

/** Why nothing was asked, or why something else came to nothing. */
export function sayWhyNot(problem: WhyNot): string {
  switch (problem.why) {
    case "SLOP_WORDS":
      return S.no[problem.body.no ?? "characters"];
    case "SLOP_DAY_FULL":
      return problem.body.nextAt === undefined
        ? S.no.often
        : sayAgain(problem.body.nextAt);
    case "SLOP_BUSY":
      return S.no.busy;
    case "SLOP_CLOSED":
      return S.no.closed;
    case "FULL_ACCOUNT_REQUIRED":
      return S.no.guest;
    case "notOpen":
      return S.no.notOpen;
    case "busy":
      return S.no.often;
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
