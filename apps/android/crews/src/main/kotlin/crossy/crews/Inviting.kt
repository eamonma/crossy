// Which of the reader's crews can be invited to a puzzle that is being solved (PROTOCOL.md section 12d, "Inviting a crew
// midway"), pinned by vectors/crews/inviting.json; the twin of packages/protocol/src/crews/inviting.ts. It reads only
// what the reader already has, and the server decides again when the button is pressed.

package crossy.crews

import crossy.protocol.CrewBrief
import crossy.protocol.Role

/** Their ids, in the order given. Whoever started the room is in each, so nobody a host has never met is invited to it,
 *  and no host learns from it of a crew they are not in. Nothing when the room has a crew: a puzzle is in one or none. */
fun crewsToInvite(you: String, people: List<RoomPerson>, roomCrewId: String?, crews: List<CrewBrief>): List<String> {
    val here = people.map { it.userId }.toSet()
    val host = people.firstOrNull { it.role == Role.HOST }?.userId
    if (roomCrewId != null || host == null || you !in here) return emptyList()
    return crews.filter { crew ->
        crew.people.any { it.userId == host && !it.asked } && crew.people.any { it.userId !in here }
    }.map { it.crewId }
}
