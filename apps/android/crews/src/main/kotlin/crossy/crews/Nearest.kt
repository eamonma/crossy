// Which of the reader's crews the people of a finished room are, or nearly are (PROTOCOL.md section 12d,
// "At a finish"), pinned by vectors/crews/nearest.json; the twin of packages/protocol/src/crews/nearest.ts.
// It reads only what the reader already has: their own crews and the room's people.

package crossy.crews

import crossy.protocol.CrewBrief
import crossy.protocol.CrewLimits
import crossy.protocol.Role

/** Someone with a seat in the room. A spectator's is a guest's, or somebody's who came to look. */
data class RoomPerson(
    val userId: String,
    val role: Role,
    /** They took their seat after the puzzle was solved. Only [crewsToOffer] asks. */
    val isLate: Boolean = false,
)

data class NearCrew(
    val crewId: String,
    /** In the crew, and not among those who solved. In the crew's order. */
    val missing: List<String>,
    /** Solved, with no chair in the crew. In the room's order. */
    val extra: List<String>,
    /** The crew has a free chair for each of [extra]. */
    val fits: Boolean,
)

/**
 * The room's own crew, or else one that everybody who solved is in, or else one with more people in both
 * the crew and the room than in only one of them. Fewest differences first, then the crew that played last.
 *
 * [roomCrewId] is as the game view gives it, null for someone not in it. [crews] are the reader's, most
 * recently played first, as `GET /crews` sends them.
 */
fun nearestCrew(you: String, people: List<RoomPerson>, roomCrewId: String?, crews: List<CrewBrief>): NearCrew? {
    val solved = people.filter { it.role != Role.SPECTATOR }.map { it.userId }
    val measured = crews.map { measure(it, solved) }
    measured.firstOrNull { it.near.crewId == roomCrewId }?.let { return it.near }
    // Somebody who watched did not solve with these people, and one person alone is not a crew.
    if (you !in solved || solved.size < 2) return null
    val holding = measured.filter { it.near.extra.isEmpty() }
    val candidates = holding.ifEmpty { measured.filter { it.both > it.differences } }
    // `minByOrNull` keeps the first of equals, the crew that played last.
    return candidates.minByOrNull { it.differences }?.near
}

private class Measured(
    val near: NearCrew,
    /** How many who solved have a chair in it. */
    val both: Int,
) {
    val differences: Int get() = near.missing.size + near.extra.size
}

private fun measure(crew: CrewBrief, solved: List<String>): Measured {
    // Somebody asked who has not answered has a chair, so they are never extra. They are not in the crew
    // either, so they are not missing.
    val missing = crew.people.filter { !it.asked && it.userId !in solved }.map { it.userId }
    val chairs = crew.people.map { it.userId }.toSet()
    val extra = solved.filter { it !in chairs }
    val fits = crew.people.size + extra.size <= CrewLimits.CHAIRS
    return Measured(NearCrew(crew.crewId, missing, extra, fits), both = solved.size - extra.size)
}
