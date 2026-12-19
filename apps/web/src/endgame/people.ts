// The room's people as the endgame draws them: a display name, and the identity colour for the
// ground they are painted on. Built from the same roster the room's toolbar and the mosaic
// read, through the shared identity palette (ui/identityRoster.ts), so a person wears one
// colour everywhere. Colour is never the only carrier: a name always stands beside its dot.
import { identityColor } from "../ui/identityRoster";

/** The slice of the room's roster the endgame reads (ui/primitives StackMember has it). */
export interface RosterMember {
  readonly userId: string;
  readonly name: string;
  /** The wire colour, `#RRGGBB`. */
  readonly color: string;
}

export interface People {
  /** The display name, or null for someone the roster no longer holds. */
  nameOf(userId: string): string | null;
  /** The identity colour on the current ground. A neutral for someone unknown. */
  colorOf(userId: string | null | undefined): string;
}

/** A person the roster cannot resolve is drawn in a neutral, never in someone else's colour. */
export const UNKNOWN_COLOR = "var(--color-sand-8)";

/** The same people with no one's colour: every name kept, everyone drawn in the neutral. The quiet
 * phone's page while the TV says the names (ENDGAME.md rulings 50 and 52). */
export function plainPeople(people: People): People {
  return { nameOf: people.nameOf, colorOf: () => UNKNOWN_COLOR };
}

export function peopleOf(
  members: readonly RosterMember[],
  isDark: boolean,
): People {
  const names = new Map<string, string>();
  const colors = new Map<string, string>();
  for (const m of members) {
    const name = m.name.trim();
    if (name !== "") names.set(m.userId, name);
    colors.set(m.userId, identityColor(m.color, isDark));
  }
  return {
    nameOf: (userId) => names.get(userId) ?? null,
    colorOf: (userId) =>
      (userId === null || userId === undefined
        ? undefined
        : colors.get(userId)) ?? UNKNOWN_COLOR,
  };
}
