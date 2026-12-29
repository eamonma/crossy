// Which of the reader's crews can be invited to a puzzle that is being solved (PROTOCOL.md section 12d,
// "Inviting a crew midway"), pinned by vectors/crews/inviting.json. It reads only what the reader already
// has: their own crews and the room's people. The server decides again when the button is pressed.
import type { NearestInput } from "./nearest";

/** Their ids, in the order given. Whoever started the room is in each, so nobody a host has never met is
 * invited to it, and no host learns from it of a crew they are not in. */
export function crewsToInvite(given: NearestInput): readonly string[] {
  const { you, people, roomCrewId, crews } = given;
  // A puzzle is in one crew or none.
  if (roomCrewId !== null) return [];
  const host = people.find((person) => person.role === "host")?.userId;
  const here = new Set(people.map((person) => person.userId));
  if (host === undefined || !here.has(you)) return [];
  return crews
    .filter(
      (crew) =>
        crew.people.some((p) => p.userId === host && !p.asked) &&
        crew.people.some((p) => !here.has(p.userId)),
    )
    .map((crew) => crew.crewId);
}
