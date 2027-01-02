// Which of the reader's crews the people of a finished room are, or nearly are (PROTOCOL.md section 12d,
// "At a finish"), pinned by vectors/crews/nearest.json. The finish, the dialog that makes a crew and New
// game all ask it. It reads only what the reader already has: their own crews and the room's people.
import type { Role } from "../board";
import { CREW_MAX_CHAIRS } from "./wire";

export interface NearestInput {
  readonly you: string;
  /** Everyone with a seat in the room. A spectator's is a guest's, or somebody's who came to look. */
  readonly people: readonly { readonly userId: string; readonly role: Role }[];
  /** The room's own crew. Null when it has none, or when the reader is not in it. */
  readonly roomCrewId: string | null;
  /** The crews the reader is in, most recently played first, as `GET /crews` sends them. */
  readonly crews: readonly {
    readonly crewId: string;
    readonly people: readonly {
      readonly userId: string;
      readonly asked: boolean;
    }[];
  }[];
}

export interface NearCrew {
  readonly crewId: string;
  /** In the crew, and not among those who solved. In the crew's order. */
  readonly missing: readonly string[];
  /** Solved, with no chair in the crew. In the room's order. */
  readonly extra: readonly string[];
  /** The crew has a free chair for each of `extra`. */
  readonly fits: boolean;
}

/**
 * The room's own crew, or else one that everybody who solved is in, or else one with more people in both
 * the crew and the room than in only one of them. Fewest differences first, then the crew that played last.
 */
export function nearestCrew(given: NearestInput): NearCrew | null {
  const { you, roomCrewId, crews } = given;
  const solved = given.people
    .filter((person) => person.role !== "spectator")
    .map((person) => person.userId);
  const measured = crews.map((crew) => {
    const chairs = new Map(crew.people.map((p) => [p.userId, p]));
    // Somebody asked who has not answered has a chair, so they are never extra. They are not in the
    // crew either, so they are not missing.
    const missing = crew.people
      .filter((p) => !p.asked && !solved.includes(p.userId))
      .map((p) => p.userId);
    const extra = solved.filter((id) => !chairs.has(id));
    const differences = missing.length + extra.length;
    const both = solved.length - extra.length;
    const near: NearCrew = {
      crewId: crew.crewId,
      missing,
      extra,
      fits: crew.people.length + extra.length <= CREW_MAX_CHAIRS,
    };
    return { near, both, differences };
  });
  const own = measured.find(({ near }) => near.crewId === roomCrewId);
  if (own !== undefined) return own.near;
  // Somebody who watched did not solve with these people, and one person alone is not a crew.
  if (!solved.includes(you) || solved.length < 2) return null;
  const holding = measured.filter(({ near }) => near.extra.length === 0);
  const candidates =
    holding.length > 0
      ? holding
      : measured.filter(({ both, differences }) => both > differences);
  // The sort keeps the order given between equals.
  const [nearest] = candidates.sort((a, b) => a.differences - b.differences);
  return nearest?.near ?? null;
}
