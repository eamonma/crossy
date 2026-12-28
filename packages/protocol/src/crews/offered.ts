// Which of the reader's crews a solved puzzle can be added to (PROTOCOL.md section 12d, "At a finish"),
// pinned by vectors/crews/offered.json. Wider than `nearestCrew` on purpose: two of a crew make an evening
// of it, whoever else was there. It reads only what the reader already has: their own crews and the
// room's people.
import type { NearestInput } from "./nearest";

export interface OfferedInput extends Omit<NearestInput, "people"> {
  readonly people: readonly (NearestInput["people"][number] & {
    /** They took their seat after the puzzle was solved (`joinedAt` after `completedAt`). */
    readonly late?: boolean;
  })[];
}

export interface CrewOffered {
  readonly crewId: string;
  /** In the crew, and not among those who solved. They will see who filled which square. In the crew's order. */
  readonly missing: readonly string[];
}

/** Every crew with the reader and somebody else who solved in it, the fewest differences first. */
export function crewsToOffer(given: OfferedInput): readonly CrewOffered[] {
  const { you, roomCrewId, crews } = given;
  // A puzzle is in one crew or none.
  if (roomCrewId !== null) return [];
  const solved = given.people
    .filter((person) => person.role !== "spectator" && person.late !== true)
    .map((person) => person.userId);
  if (!solved.includes(you)) return [];
  return (
    crews
      .map(({ crewId, people }) => {
        const inside = people.filter((p) => !p.asked).map((p) => p.userId);
        const chairs = people.map((p) => p.userId);
        const missing = inside.filter((id) => !solved.includes(id));
        // Somebody asked who has not answered is neither missing nor new, as in `nearestCrew`.
        const extra = solved.filter((id) => !chairs.includes(id));
        return {
          crewId,
          missing,
          differences: missing.length + extra.length,
          there: inside.length - missing.length,
        };
      })
      .filter(({ there }) => there >= 2)
      // The sort keeps the order given between equals.
      .sort((a, b) => a.differences - b.differences)
      .map(({ crewId, missing }) => ({ crewId, missing }))
  );
}
