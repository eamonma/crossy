// The other people on the board, square by square, as the grid draws them. A participant's `color` is
// a wire value that is never painted (PROTOCOL.md section 4): here it becomes the roster colour every
// other surface shows for that person.
import { Copy } from "@crossy/copy/web";
import { initialOf } from "@crossy/protocol";
import type { Direction } from "@crossy/engine";
import type { PresenceEntry } from "./CrosswordGrid";
import { IDENTITY_ROSTER, identityColor } from "./identityRoster";
import { initialInk } from "./initialInk";

interface Person {
  readonly userId: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly color: string;
}
interface At {
  readonly userId: string;
  readonly cell: number;
  readonly direction: Direction;
}

/** For someone the participant list does not have (yet): the roster's grey, as in a check vote. */
const UNKNOWN = IDENTITY_ROSTER.find(({ name }) => name === "slate")!;

/** The colour of one person's marks on the board. */
export function boardColor(
  participants: readonly Person[],
  userId: string,
  isDark: boolean,
): string {
  const person = participants.find((p) => p.userId === userId);
  if (person === undefined) return isDark ? UNKNOWN.dark : UNKNOWN.light;
  return identityColor(person.color, isDark);
}

export function boardPresence(
  cursors: Iterable<At>,
  participants: readonly Person[],
  selfUserId: string | null,
  isDark: boolean,
): Map<number, PresenceEntry[]> {
  const byCell = new Map<number, PresenceEntry[]>();
  for (const { userId, cell, direction } of cursors) {
    if (userId === selfUserId) continue;
    const person = participants.find((p) => p.userId === userId);
    const color = boardColor(participants, userId, isDark);
    const entry: PresenceEntry = {
      userId,
      initial: initialOf(person?.displayName ?? Copy.common.someone),
      avatarUrl: person?.avatarUrl ?? null,
      color,
      ink: initialInk(color, isDark),
      direction,
    };
    const here = byCell.get(cell);
    if (here === undefined) byCell.set(cell, [entry]);
    else here.push(entry);
  }
  return byCell;
}
