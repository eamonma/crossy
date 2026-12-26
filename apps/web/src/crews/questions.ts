// What a crew's page asks before it does something grave, and who may do it. Pure: the
// page gives the act.
import { longestIn } from "@crossy/protocol";
import type { Crew, CrewPerson } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { Question } from "./Confirm";
import { calledAtTable, crewName } from "./words";

const C = Copy.crews.confirm;
type Act = Question["act"];

/** Whoever has been in longest removes people, and never themselves. */
export const canRemove = (
  crew: Pick<Crew, "canRemove">,
  person: Pick<CrewPerson, "userId" | "asked">,
  you: string,
): boolean => !person.asked && person.userId !== you && crew.canRemove === you;

/** A question is taken back by whoever asked, or by whoever has been in longest. */
export const canTakeBack = (
  crew: Pick<Crew, "canRemove" | "you">,
  person: Pick<CrewPerson, "userId" | "asked">,
  you: string,
): boolean =>
  person.asked &&
  (crew.canRemove === you || crew.you.asked.includes(person.userId));

/** `turnOff` turns this crew's invitations off, which may be all that somebody leaving wants. It is offered
 * only while there are any. */
export function askLeave(
  crew: Crew,
  you: string,
  act: Act,
  turnOff: Act,
): Question {
  const words = C.leave;
  const called = calledAtTable(crew.people);
  const rest = crew.people.filter(
    (person) => person.userId !== you && !person.asked,
  );
  const next = longestIn(rest);
  return {
    title: words.title({ crew: crewName(crew, you) }),
    body:
      next === null
        ? words.last
        : crew.canRemove === you
          ? `${words.body} ${words.successor({ name: called.get(next.userId)! })}`
          : words.body,
    yes: words.yes,
    grave: true,
    act,
    instead:
      crew.you.invitations === "on"
        ? { yes: words.instead, act: turnOff }
        : undefined,
  };
}

export function askRemove(
  crew: Crew,
  person: CrewPerson,
  you: string,
  act: Act,
): Question {
  const name = calledAtTable(crew.people).get(person.userId)!;
  const words = person.asked ? C.takeBack : C.remove;
  return {
    title: person.asked
      ? C.takeBack.title({ name })
      : C.remove.title({ name, crew: crewName(crew, you) }),
    body: words.body({ name }),
    yes: person.asked ? C.takeBack.yes : C.remove.yes({ name }),
    grave: true,
    act,
  };
}

export function askNewLink(crew: Crew, you: string, act: Act): Question {
  const words = C.newLink;
  return {
    title: words.title({ crew: crewName(crew, you) }),
    body: words.body,
    yes: words.yes,
    grave: false,
    act,
  };
}
