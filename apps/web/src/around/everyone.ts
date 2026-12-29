// Who stands round the board: the people in the room, and in a crew's puzzle an outline for each of the
// crew who has not come. `crew` is the room's own answer, and null for somebody who is not in that crew, so
// nobody is shown a crew they are not in (PROTOCOL.md section 12d).
import { initialOf, wireColorForSlot } from "@crossy/protocol";
import type { CrewBrief } from "@crossy/protocol";
import { calledAtTable } from "../crews/words";
import type { StackMember } from "../ui/primitives";
import { groupOf } from "../ui/roomBar";
import { startingAt } from "./places";

export interface Everyone {
  readonly people: readonly StackMember[];
  /** Whoever of the crew has not come, somebody who has not answered the crew included. */
  readonly toCome: readonly StackMember[];
}

export function everyone({
  members,
  crew,
  selfId,
  over,
  were,
}: {
  members: readonly StackMember[];
  crew: CrewBrief | null;
  selfId: string | null;
  /** The puzzle is over, so nobody is still to come. */
  over: boolean;
  /** Everybody who has been in the room while this page was open. One of them who is not in it any more was
   * removed by the host, and is not on their way. */
  were: ReadonlySet<string>;
}): Everyone {
  const others = new Set(groupOf(members, selfId));
  const people = members.filter((m) => m.userId === selfId || others.has(m));
  if (crew === null || over) return { people, toCome: [] };
  const came = new Set(members.map((m) => m.userId));
  const called = calledAtTable(crew.people);
  const toCome = crew.people
    .filter(({ userId }) => !came.has(userId) && !were.has(userId))
    .map(({ userId, avatarUrl, slot }): StackMember => {
      const name = called.get(userId)!;
      return {
        userId,
        name,
        initial: initialOf(name),
        avatarUrl,
        color: wireColorForSlot(userId, slot),
        connected: false,
        role: "solver",
      };
    });
  return { people, toCome };
}

/**
 * The order they stand in: the reader, and the rest following round. A crew's people keep the crew's order,
 * whether they have come or not, so that an outline is filled where it stands. Anybody else comes after.
 */
export function inOrder(
  people: readonly StackMember[],
  toCome: readonly StackMember[],
  crew: CrewBrief | null,
  selfId: string | null,
): StackMember[] {
  const all = new Map([...people, ...toCome].map((one) => [one.userId, one]));
  const ofCrew = (crew?.people ?? []).flatMap(({ userId }) => {
    const one = all.get(userId);
    all.delete(userId);
    return one === undefined ? [] : [one];
  });
  return startingAt([...ofCrew, ...all.values()], (m) => m.userId === selfId);
}
