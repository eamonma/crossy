// The waiting rooms this phone has been in, so that coming back leads into one (the twin of
// apps/web/src/slop/lately.ts). The server has no route that says what a person has running, so a room that
// was opened somewhere else is found when they ask (`SLOP_RUNNING`).
//
// What is kept is ids and the link's own token, for one account, and never a word, a title or a pattern
// (INV-S11).

package crossy.ui.slop

import crossy.protocol.SlopToken

data class SlopLatelyRoom(
    val roomId: String,
    val token: SlopToken,
    /** This person asked. */
    val mine: Boolean,
)

/** One line of text between runs. The composition root keeps it in preferences. */
interface SlopShelf {
    var kept: String?

    class InMemory(override var kept: String? = null) : SlopShelf
}

class SlopLately(private val shelf: SlopShelf) {
    /** Newest first. */
    fun rooms(you: String): List<SlopLatelyRoom> {
        val lines = shelf.kept?.lines().orEmpty()
        if (lines.firstOrNull() != you) return emptyList()
        return lines.drop(1).mapNotNull { line ->
            val (roomId, token, mine) = line.split(' ').takeIf { it.size == 3 } ?: return@mapNotNull null
            SlopLatelyRoom(roomId, SlopToken.of(token) ?: return@mapNotNull null, mine == MINE)
        }
    }

    fun remember(room: SlopLatelyRoom, you: String) = keep(listOf(room) + rooms(you).filter { it.roomId != room.roomId }, you)
    fun forget(roomId: String, you: String) = keep(rooms(you).filter { it.roomId != roomId }, you)

    /** Somebody signed out. */
    fun clear() {
        shelf.kept = null
    }

    private fun keep(rooms: List<SlopLatelyRoom>, you: String) {
        if (rooms.isEmpty()) return clear()
        shelf.kept = (listOf(you) + rooms.take(MOST).map { "${it.roomId} ${it.token.value} ${if (it.mine) MINE else "theirs"}" }).joinToString("\n")
    }

    private companion object {
        /** Someone waits in one room, or in a friend's while their own is being made. */
        const val MOST = 4
        const val MINE = "mine"
    }
}
