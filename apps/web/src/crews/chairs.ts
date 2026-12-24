// The chairs at a crew's table, from what the server says about the crew. Pure.
import { initialOf } from "@crossy/protocol";
import type { Crew, CrewPerson, CrewPuzzleOn } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { Chair } from "./CrewTable";
import { calledAtTable } from "./words";

/** The puzzle that lies on a crew's table: the newest being solved. */
export const onTable = (crew: Pick<Crew, "on">): CrewPuzzleOn | null =>
  crew.on[0] ?? null;

/**
 * A chair is pushed back only when its person is known not to have the room open. With no puzzle, or
 * when the server could not find out who is there (`here: null`), every chair is at rest and nothing is
 * said: unknown is not nobody (PROTOCOL.md section 12d, "Who is in the room").
 */
export function crewChairs(
  people: readonly CrewPerson[],
  you: string | null,
  here: readonly string[] | null,
): Chair[] {
  const called = calledAtTable(people);
  return people.map((person) => {
    const name = called.get(person.userId) ?? Copy.common.someone;
    const inRoom = here?.includes(person.userId) ?? false;
    return {
      id: person.userId,
      name: person.userId === you ? Copy.crews.you : name,
      initial: initialOf(name),
      avatarUrl: person.avatarUrl,
      slot: person.slot,
      state: person.asked ? "asked" : here === null || inRoom ? "up" : "back",
      note: person.asked
        ? Copy.crews.person.asked
        : inRoom
          ? Copy.crews.person.here
          : undefined,
    };
  });
}
