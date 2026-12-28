// People, crews and asks for the tests in this folder. Test support only.
import { wireColorForSlot } from "@crossy/protocol";
import type { AskedRoom, ClueAsk, Crew, CrewPerson } from "@crossy/protocol";
import type { StackMember } from "../ui/primitives";

export const member = (
  userId: string,
  over: Partial<StackMember> = {},
): StackMember => {
  const name = userId[0]!.toUpperCase() + userId.slice(1);
  return {
    userId,
    name,
    initial: name[0]!,
    avatarUrl: null,
    color: wireColorForSlot(userId, 0),
    connected: true,
    role: "solver",
    ...over,
  };
};

export const seat = (
  userId: string,
  over: Partial<CrewPerson> = {},
): CrewPerson => ({
  userId,
  name: userId[0]!.toUpperCase() + userId.slice(1),
  avatarUrl: null,
  slot: 3,
  joinedAt: "2026-12-20T10:00:00.000Z",
  asked: false,
  ...over,
});

export const crewOf = (
  crewId: string,
  people: readonly CrewPerson[],
): Crew => ({
  crewId,
  name: null,
  madeBy: "me",
  canRemove: "me",
  people,
  you: { invitations: "on", asked: [] },
  on: [],
  making: [],
  lastSolvedAt: null,
});

export const askBy = (
  userId: string,
  number: number,
  direction: "across" | "down",
  askedAt = "2026-12-27T20:00:00.000Z",
  wasFilled = false,
): ClueAsk => ({
  clue: { number, direction, text: "Harbor sight at dawn" },
  by: {
    userId,
    name: userId[0]!.toUpperCase() + userId.slice(1),
    avatarUrl: null,
    slot: 4,
  },
  askedAt,
  wasFilled,
});

/** A room somebody asked the reader in, with their seat in it. */
export const roomOf = (
  gameId: string,
  asks: AskedRoom["asks"],
  over: Partial<AskedRoom> = {},
): AskedRoom => ({
  gameId,
  name: null,
  title: `Puzzle ${gameId}`,
  rows: 3,
  cols: 3,
  mask: ["..#", "...", "#.."],
  inRoom: true,
  muted: false,
  asks,
  ...over,
});
