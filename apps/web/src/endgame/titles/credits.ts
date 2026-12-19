// The titles at rest, to read without playing anything (ENDGAME.md 5.9, "Watching them again"):
// each title as it played, its name, its line and who, in their colours. The room's moment names
// nobody. None while the reveal plays, so nothing says who before it is over on this device, and
// none for a room without titles, which then has no section and no control to play them again.
// Pure.
import type { SaidTitle } from "./reader";

export interface CreditPerson {
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

export interface Credit {
  /** The title's name, "The sprinter". */
  readonly name: string;
  /** Its line, the counted fact. */
  readonly line: string;
  /** Who it names, in the order sent; nobody for the room's moment. */
  readonly people: readonly CreditPerson[];
}

export function restingCredits(
  titles: readonly SaidTitle[],
  revealing: boolean,
  nameOf: (userId: string) => string,
  colorOf: (userId: string | null) => string,
): Credit[] | null {
  if (revealing || titles.length === 0) return null;
  return titles.map((t) => ({
    name: t.name,
    line: t.line,
    people: t.userIds.map((id) => ({
      id,
      name: nameOf(id),
      color: colorOf(id),
    })),
  }));
}
