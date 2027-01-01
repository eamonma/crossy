// Which squares of a room show a handwritten letter, and how each is drawn (DESIGN.md D54), from the same state as the
// letters. A friend's is in their colour and your own is in the board's ink, as every printed letter is. A solved board
// is the room's, and has each square's colour under its letter: there they are all ink, as its guesses are.
import { useMemo, useRef } from "react";
import type { GameStatus } from "@crossy/protocol";
import { NO_HANDS } from "../grid/hands";
import type { Hands, SquareHand } from "../grid/hands";
import { handPath } from "../grid/parts/handPath";

export interface WrittenRoom {
  readonly status: GameStatus;
  readonly overlay: readonly { readonly cell: number }[];
  renderHand(cell: number): string | undefined;
  writerOf(cell: number): string | null;
}

/** How much of a friend's colour there is in their hand, the rest being ink: enough ink that the palest of the
 * colours stands 3 to 1 on the square (tokenContrast.test.ts). */
export const HAND_SHARE = 0.85;
export const friendsInk = (color: string): string =>
  `color-mix(in srgb, ${color} ${HAND_SHARE * 100}%, var(--letter))`;

/**
 * `colorOf` is a writer's colour, or null for the board's ink. What has not changed since `before` is not read again,
 * and where nothing has it is `before` itself, so a board is drawn anew only for a hand that came, went or changed.
 */
export function roomHands(
  room: WrittenRoom,
  cellCount: number,
  colorOf: (userId: string) => string | null,
  before: Hands = NO_HANDS,
): Hands {
  const solved = room.status === "completed";
  const hands = new Map<number, SquareHand>();
  let same = true;
  for (let cell = 0; cell < cellCount; cell += 1) {
    const text = room.renderHand(cell);
    if (text === undefined) continue;
    const was = before.get(cell);
    const path = was?.text === text ? was.path : handPath(text);
    if (path === null) continue;
    // One that is not sent yet is this person's, whoever wrote what it covers.
    const by = room.overlay.some((mine) => mine.cell === cell)
      ? null
      : room.writerOf(cell);
    const color = solved || by === null ? null : colorOf(by);
    const kept = was?.path === path && was.color === color;
    hands.set(cell, kept ? was : { text, path, color });
    same &&= kept;
  }
  if (same && hands.size === before.size) return before;
  return hands.size === 0 ? NO_HANDS : hands;
}

/** The same, kept from one version of the room to the next. Hold `colorOf` still. */
export function useRoomHands(
  room: WrittenRoom,
  version: number,
  cellCount: number,
  colorOf: (userId: string) => string | null,
): Hands {
  const last = useRef(NO_HANDS);
  return useMemo(() => {
    void version;
    last.current = roomHands(room, cellCount, colorOf, last.current);
    return last.current;
  }, [room, version, cellCount, colorOf]);
}
