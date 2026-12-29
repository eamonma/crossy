// A puzzle joining a crew and leaving one, in words (PROTOCOL.md section 12d, "Adding a puzzle" and "Inviting
// a crew midway"). A
// crew nobody named is called by its people, which does not read as a place to add something to, so each
// sentence has its own for one.
import type { CrewBrief } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { WhyNot } from "./api";
import type { Question } from "./Confirm";
import { calledAtTable, crewName, sayPeople, sayWhyNot } from "./words";

const C = Copy.crews.finish.puzzle;
const I = Copy.crews.invite;
type Called = Pick<CrewBrief, "name" | "people">;

const isAlone = (crew: Called, you: string): boolean =>
  crew.name === null && crew.people.every((person) => person.userId === you);

export function sayAddTo(puzzle: string, crew: Called, you: string): string {
  const say = crew.name === null ? C.titleUnnamed : C.title;
  return say({ puzzle, crew: crewName(crew, you) });
}

/** The most names a button says. The row's heading, or the crew itself, says the rest. */
const NAMES_ON_A_BUTTON = 3;

function othersOnAButton(crew: Called, you: string): string {
  const others = crew.people.flatMap(({ userId }) =>
    userId === you ? [] : [userId],
  );
  return sayPeople(others, calledAtTable(crew.people), null, NAMES_ON_A_BUTTON);
}

export const sayAddButton = (crew: Called, you: string): string =>
  crew.name === null
    ? C.addUnnamed({ crew: othersOnAButton(crew, you) })
    : C.add({ crew: crew.name });

export const sayInviteButton = (crew: Called, you: string): string =>
  crew.name === null
    ? I.actionUnnamed({ crew: othersOnAButton(crew, you) })
    : I.action({ crew: crew.name });

export function sayInviting(crew: Called, you: string): string {
  const say = crew.name === null ? I.invitingUnnamed : I.inviting;
  return say({ crew: crewName(crew, you) });
}

export function sayInvited(crew: Called, you: string): string {
  const say = crew.name === null ? I.invitedUnnamed : I.invited;
  return say({ crew: crewName(crew, you) });
}

export function sayJoined(puzzle: string, crew: Called, you: string): string {
  if (isAlone(crew, you)) return C.joinedAlone({ puzzle });
  const say = crew.name === null ? C.joinedUnnamed : C.joined;
  return say({ puzzle, crew: crewName(crew, you) });
}

export function sayNotAdded(puzzle: string, crew: Called, you: string): string {
  const say = crew.name === null ? C.failedUnnamed : C.failed;
  return say({ puzzle, crew: crewName(crew, you) });
}

/** Why a request came to nothing, where the reader can do something about it. Null for the rest. */
function whatToDo(answer: WhyNot): string | null {
  switch (answer.why) {
    case "offline":
    case "busy":
    case "signedOut":
      return sayWhyNot(answer);
    case "CREW_NOT_FOUND":
      return Copy.crews.page.missing.title;
    default:
      return null;
  }
}

export const whyNotAdded = (
  answer: WhyNot,
  puzzle: string,
  crew: Called,
  you: string,
): string => whatToDo(answer) ?? sayNotAdded(puzzle, crew, you);

export const whyNotRemoved = (answer: WhyNot, puzzle: string): string =>
  whatToDo(answer) ?? Copy.crews.error.removePuzzle({ puzzle });

/** `answer` is null where the server said no more than that another crew has the puzzle. */
export function whyNotInvited(
  answer: WhyNot | undefined,
  crew: Called,
  you: string,
): string {
  // The crew's day or the reader's hour is full, which has words of its own.
  if (answer?.why === "busy") return Copy.crews.newGame.tooMany;
  if (answer?.why === "GAME_ENDED") return sayWhyNot(answer);
  const say = crew.name === null ? I.failedUnnamed : I.failed;
  return (
    (answer === undefined ? null : whatToDo(answer)) ??
    say({ crew: crewName(crew, you) })
  );
}

/** The question before a puzzle is taken out. */
export function askRemovePuzzle(
  puzzle: string,
  crew: Called,
  you: string,
  act: Question["act"],
  /** Whether the puzzle is still being solved. */
  when: "solved" | "solving" = "solved",
): Question {
  const words = Copy.crews.confirm.removePuzzle;
  const say = crew.name === null ? words.titleUnnamed : words.title;
  return {
    title: isAlone(crew, you)
      ? words.titleAlone({ puzzle })
      : say({ puzzle, crew: crewName(crew, you) }),
    body: when === "solved" ? words.body : words.bodyOn,
    yes: words.yes,
    // It can be added again, by the button it was added with.
    grave: false,
    act,
  };
}
