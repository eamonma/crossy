// Who can be asked about a clue, as the menu lists them (design/solve/ASKING.md A3), and whose faces stand
// by the line after a call (A8). Pure: the room's roster and the reader's crews arrive as data, and
// nothing here asks the server anything.
import { initialOf, wholeName, wireColorForSlot } from "@crossy/protocol";
import type { Crew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import type { StackMember } from "../ui/primitives";

export interface Askable {
  readonly userId: string;
  /** Whole, and common.someone for somebody with none. */
  readonly name: string;
  readonly initial: string;
  readonly avatarUrl: string | null;
  /** The wire's colour, painted by the identity roster as everybody's is. */
  readonly color: string;
}

export interface WhoToAsk {
  /** Everybody else who is connected, whom a call would reach. */
  readonly here: readonly Askable[];
  /** Everybody else of the room, those who are away first, each in the order they joined. */
  readonly room: readonly Askable[];
  /** People of the reader's crews with no seat in the room, each once. */
  readonly crews: readonly Askable[];
}

export function askable(person: {
  readonly userId: string;
  readonly name: string | null;
  readonly avatarUrl: string | null;
  readonly color: string;
}): Askable {
  const name = wholeName(person.name) ?? Copy.common.someone;
  return {
    userId: person.userId,
    name,
    initial: initialOf(name),
    avatarUrl: person.avatarUrl,
    color: person.color,
  };
}

/** `members` is in the order people joined, as the room's store keeps them. */
export function whoToAsk(from: {
  readonly members: readonly StackMember[];
  readonly selfId: string | null;
  readonly crews: readonly Pick<Crew, "people">[];
}): WhoToAsk {
  const others = from.members.filter((m) => m.userId !== from.selfId);
  const here = others.filter((m) => m.connected);
  const away = others.filter((m) => !m.connected);
  const met = new Set(from.members.map((m) => m.userId));
  if (from.selfId !== null) met.add(from.selfId);
  const crews: Askable[] = [];
  for (const crew of from.crews)
    for (const person of crew.people) {
      if (person.asked || met.has(person.userId)) continue;
      met.add(person.userId);
      crews.push(
        askable({
          ...person,
          color: wireColorForSlot(person.userId, person.slot),
        }),
      );
    }
  return {
    here: here.map(askable),
    room: [...away, ...here].map(askable),
    crews,
  };
}

/** Those who are away, the most recently here first. `leftAt` is when this page saw each of them go; of
 * the ones who were gone before it opened, the last to join comes first. */
export function awayLately(
  members: readonly StackMember[],
  selfId: string | null,
  leftAt: ReadonlyMap<string, number>,
): readonly Askable[] {
  return members
    .map((m, joined) => ({ m, joined, at: leftAt.get(m.userId) ?? -1 }))
    .filter(({ m }) => !m.connected && m.userId !== selfId)
    .sort((a, b) => b.at - a.at || b.joined - a.joined)
    .map(({ m }) => askable(m));
}
