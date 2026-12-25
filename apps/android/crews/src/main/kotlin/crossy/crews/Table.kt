// Where each chair is drawn and who has been in longest (PROTOCOL.md section 12d, "People and chairs"),
// pinned by the `seats` and `longestIn` of vectors/crews/table.json; the twins of `tableSeats` and
// `longestIn` in packages/protocol/src/crews/table.ts. The order people come in is the server's.

package crossy.crews

import crossy.protocol.WireTime

/** One chair: degrees clockwise from the head of the table, seen from above. The foot is 180. */
data class Seat(val userId: String, val angle: Double)

/**
 * Where each chair stands, going round from the foot. [you] sit at the foot of your own view of the
 * table. If you are not one of the people a chair is kept for you, set after the last; with no [you],
 * signed out or at a full table, the first person is at the foot.
 */
fun tableSeats(people: List<String>, you: String?): List<Seat> {
    val chairs = if (you == null || you in people) people else people + you
    val foot = chairs.indexOf(you).coerceAtLeast(0)
    return chairs.indices.map { i ->
        Seat(chairs[(foot + i) % chairs.size], (180 + 360.0 * i / chairs.size) % 360)
    }
}

/** When somebody came into the crew, null for someone only asked. */
data class ChairTimes(val userId: String, val joinedAt: String?)

/** Who has been in longest, and so can remove people: the earliest to come in, then by id. The server
 *  says who that is now (`canRemove`); an app asks for who it will be once the reader has left. */
fun longestIn(people: List<ChairTimes>): String? =
    people
        .mapNotNull { person -> person.joinedAt?.let(WireTime::milliseconds)?.let { person.userId to it } }
        .minWithOrNull(compareBy({ it.second }, { it.first }))
        ?.first
