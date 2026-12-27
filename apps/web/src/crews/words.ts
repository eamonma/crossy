// How a crew and its people are said. The server sends names and never a sentence (PROTOCOL.md section
// 12d, "Names"): a crew nobody named is null on the wire, and is called here by its other people, so
// nobody reads their own name and everybody reads whoever made it. What this makes is never stored.
import { crewTitle, wholeName } from "@crossy/protocol";
import type { NamedPerson } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { joinList } from "../ui/listJoin";
import type { WhyNot } from "./api";

const C = Copy.crews;

/** A crew's name, or its people's, for one reader. `you` is null for someone looking in by the link. */
export function crewName(
  crew: {
    readonly name: string | null;
    readonly people: readonly NamedPerson[];
  },
  you: string | null,
): string {
  const title = crewTitle(crew, you);
  if ("name" in title) return title.name;
  if (title.names.length === 0) return C.new;
  return joinList([
    ...title.names.map((name) => name ?? Copy.common.someone),
    ...(title.more > 0 ? [C.more({ count: title.more })] : []),
  ]);
}

/** What each person is called: by their name, whole. */
export function calledAtTable(
  people: readonly NamedPerson[],
): ReadonlyMap<string, string> {
  return new Map(
    people.map((person) => [
      person.userId,
      wholeName(person.name) ?? Copy.common.someone,
    ]),
  );
}

/** The most names a sentence says before it counts the rest. */
const NAMES_SAID = 5;

/** These people in a sentence, by what they are called at the table. The reader comes first, as
 * "You". */
export function sayPeople(
  ids: readonly string[],
  called: ReadonlyMap<string, string>,
  you: string | null,
  max: number = NAMES_SAID,
): string {
  const names = [
    ...(you !== null && ids.includes(you) ? [C.you] : []),
    ...ids.flatMap((id) =>
      id === you ? [] : [called.get(id) ?? Copy.common.someone],
    ),
  ];
  return joinList(
    names.length > max
      ? [...names.slice(0, max - 1), C.more({ count: names.length - max + 1 })]
      : names,
  );
}

/** A puzzle's name, or its size where it has none. */
export function puzzleName(puzzle: {
  readonly title: string | null;
  readonly rows: number;
  readonly cols: number;
}): string {
  const title = puzzle.title?.trim();
  return title !== undefined && title !== ""
    ? title
    : Copy.common.untitledRoom({ cols: puzzle.cols, rows: puzzle.rows });
}

/** How long a puzzle took, inside a sentence: "41 minutes", "1 hour 12 minutes". */
export function sayTime(seconds: number): string {
  const all = Math.round(seconds / 60);
  if (all < 1) return C.time.underMinute;
  const minutes = C.time.minutes({ count: all % 60 });
  if (all < 60) return minutes;
  const hours = C.time.hours({ count: Math.floor(all / 60) });
  return all % 60 === 0 ? hours : C.time.hoursMinutes({ hours, minutes });
}

/** The same time where there is hardly room for it: "1 hr 12 min". */
export function sayTimeBriefly(seconds: number): string {
  const all = Math.round(seconds / 60);
  const { brief } = C.time;
  if (all < 1) return brief.underMinute;
  const minutes = brief.minutes({ count: all % 60 });
  if (all < 60) return minutes;
  const hours = brief.hours({ count: Math.floor(all / 60) });
  return all % 60 === 0 ? hours : C.time.hoursMinutes({ hours, minutes });
}

/** Why something came to nothing, where the screen has no better words of its own. */
export function sayWhyNot(problem: WhyNot): string {
  switch (problem.why) {
    case "offline":
      return Copy.common.errors.network;
    case "busy":
      return Copy.common.errors.rateLimited;
    case "signedOut":
      return Copy.common.errors.unauthorized;
    case "notOpen":
      return C.error.notYet;
    case "DENIED":
      return C.link.denied.title;
    case "CREW_LIMIT":
      return C.error.limit;
    case "CREW_FULL":
      return C.error.full;
    case "NAME_TOO_LONG":
      return C.error.nameTooLong;
    case "NAME_INVALID":
      return C.error.nameInvalid;
    case "GAME_ENDED":
      return problem.body.how === "closed"
        ? C.error.puzzleClosed
        : C.error.puzzleSolved;
    case "INVITATION_ENDED":
      switch (problem.body.how) {
        case "solved":
          return C.error.puzzleSolved;
        case "closed":
          return C.error.puzzleClosed;
        case "crewGone":
          return C.error.gone;
        case "neverMade":
          return C.error.neverMade;
        default:
          return C.error.withdrawn;
      }
    // What it was may be over by the time it is asked for.
    case "SLOP_OVER":
      return problem.body.how === "solved"
        ? C.error.puzzleSolved
        : problem.body.how === "closed"
          ? C.error.puzzleClosed
          : C.error.neverMade;
    case "SLOP_NOT_FOUND":
      return C.error.neverMade;
    case "INVITATION_NOT_FOUND":
      return C.error.withdrawn;
    default:
      return Copy.common.errors.unknown;
  }
}
