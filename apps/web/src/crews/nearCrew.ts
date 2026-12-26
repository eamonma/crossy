// The reader's crew that the people of a finished room are, or nearly are, for the finish, the dialog
// that makes a crew, and New game. Which crew that is, `nearestCrew` says (vectors/crews/nearest.json).
import { nearestCrew } from "@crossy/protocol";
import type { CrewBrief, NearCrew, NearestInput } from "@crossy/protocol";
import type { CrewsDesk } from "./desk";

export interface CrewAtFinish extends NearCrew {
  readonly crew: CrewBrief;
  /** Everyone in it solved the puzzle, and nobody else did. */
  readonly same: boolean;
}

export function crewNear(
  you: string,
  people: NearestInput["people"],
  crews: readonly CrewBrief[],
  roomCrewId: string | null = null,
): CrewAtFinish | null {
  const near = nearestCrew({ you, people, roomCrewId, crews });
  const crew = crews.find((one) => one.crewId === near?.crewId);
  return near === null || crew === undefined
    ? null
    : {
        ...near,
        crew,
        same: near.missing.length === 0 && near.extra.length === 0,
      };
}

/**
 * The crews the reader is in, with the room's own among them whatever else is known. Null while they are
 * still on their way, when a crew they are nearly could be missed; none when they could not be read.
 */
export function crewsKnown(
  desk: CrewsDesk | null,
  roomCrew: CrewBrief | null,
): readonly CrewBrief[] | null {
  const crews = desk?.crews.phase === "ready" ? desk.crews.data : [];
  if (roomCrew !== null && desk?.left.has(roomCrew.crewId) !== true)
    return crews.some((crew) => crew.crewId === roomCrew.crewId)
      ? crews
      : [roomCrew, ...crews];
  return desk?.crews.phase === "loading" ? null : crews;
}
