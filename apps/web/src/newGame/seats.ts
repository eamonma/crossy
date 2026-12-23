// The places round a square board, for whoever the game is with. The reader is at the foot of their own
// view, and everyone else follows clockwise in the crew's order. Pure.
import type { CrewPerson } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { initialOf } from "../crews/CrewTable";
import { calledAtTable } from "../crews/words";

/** How many sit at the foot, left, head and right, for one person to twelve, which is a full crew. */
const SIDES = [
  [1, 0, 0, 0],
  [1, 0, 1, 0],
  [1, 1, 0, 1],
  [1, 1, 1, 1],
  [1, 1, 2, 1],
  [1, 2, 1, 2],
  [1, 2, 2, 2],
  [2, 2, 2, 2],
  [2, 2, 3, 2],
  [2, 3, 2, 3],
  [2, 3, 3, 3],
  [3, 3, 3, 3],
] as const;

export interface Seat {
  readonly id: string;
  readonly name: string;
  readonly initial: string;
  readonly avatarUrl: string | null;
  /** The person's colour; null for a place kept for whoever comes by the link. */
  readonly slot: number | null;
  /** 0 the foot, 1 the left, 2 the head, 3 the right. */
  readonly side: number;
  /** How far along that side, from its left or its top. */
  readonly along: number;
  /** Nobody sits here yet. */
  readonly open: boolean;
}

export function seatsFor(
  people: readonly CrewPerson[],
  you: string,
): readonly Seat[] {
  const called = calledAtTable(people);
  const at = Math.max(
    0,
    people.findIndex((person) => person.userId === you),
  );
  const round = [...people.slice(at), ...people.slice(0, at)];
  const sides = SIDES[Math.min(round.length, SIDES.length) - 1] ?? [];
  let next = 0;
  return sides.flatMap((count, side) =>
    Array.from({ length: count }, (_, i): Seat => {
      const person = round[next++]!;
      const name = called.get(person.userId) ?? Copy.crews.someone;
      const share = (i + 0.5) / count;
      return {
        id: person.userId,
        name: person.userId === you ? Copy.crews.you : name,
        initial: initialOf(name),
        avatarUrl: person.avatarUrl,
        slot: person.slot,
        side,
        // Clockwise: right to left along the foot, up the left side, along the head, down the right.
        along: side < 2 ? 1 - share : share,
        open: person.asked,
      };
    }),
  );
}

/** The reader, and three places for whoever opens the room's link. */
export const seatsByLink = (you: CrewPerson): readonly Seat[] => [
  ...seatsFor([you], you.userId),
  ...[1, 2, 3].map((side): Seat => ({
    id: `link-${side}`,
    name: "",
    initial: "",
    avatarUrl: null,
    slot: null,
    side,
    along: 0.5,
    open: true,
  })),
];
