// Which of the reader's crews a solved puzzle can be added to (PROTOCOL.md section 12d, "At a finish"), pinned by
// vectors/crews/offered.json; the twin of packages/protocol/src/crews/offered.ts. Wider than [nearestCrew] on purpose:
// two of a crew make an evening of it, whoever else was there.

package crossy.crews

import crossy.protocol.CrewBrief
import crossy.protocol.Role

data class CrewOffered(
    val crewId: String,
    /** In the crew, and not among those who solved. They will see who filled which square. In the crew's order. */
    val missing: List<String>,
)

/** Every crew with the reader and somebody else who solved in it, the fewest differences first and then in the order
 *  given. Nothing when the room has a crew: a puzzle is in one or none. */
fun crewsToOffer(you: String, people: List<RoomPerson>, roomCrewId: String?, crews: List<CrewBrief>): List<CrewOffered> {
    val solved = people.filter { it.role != Role.SPECTATOR && !it.isLate }.map { it.userId }
    if (roomCrewId != null || you !in solved) return emptyList()
    return crews.mapNotNull { crew ->
        val inside = crew.people.filter { !it.asked }.map { it.userId }
        val missing = inside.filter { it !in solved }
        if (inside.size - missing.size < 2) return@mapNotNull null
        // Somebody asked who has not answered is neither missing nor new, as in [nearestCrew].
        val chairs = crew.people.map { it.userId }.toSet()
        val extra = solved.count { it !in chairs }
        missing.size + extra to CrewOffered(crew.crewId, missing)
    }.sortedBy { it.first }.map { it.second }
}
