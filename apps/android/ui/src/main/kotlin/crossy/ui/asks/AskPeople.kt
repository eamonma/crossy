// Whom a held clue can be asked of (design/solve/ASKING.md A3, A4, A7, A8): worked out from the room's roster
// and the reader's crews, and nothing else. Pure, so every rule is pinned with no screen.

package crossy.ui.asks

import crossy.protocol.Crew
import crossy.protocol.GameStatus
import crossy.ui.FlareClue
import crossy.ui.GridSelection
import crossy.ui.RosterMember

data class AskPeople(
    /** `asking.menu.everyone`: somebody else is connected to be shown the clue. */
    val everyone: Boolean,
    /** Everybody else of the room: those who are not connected, then those who are, each in the order they joined. */
    val room: List<RosterMember>,
    /** The people who share a crew with the reader and have no seat in the room, each once. */
    val crews: List<RosterMember>,
) {
    val isEmpty: Boolean get() = !everyone && room.isEmpty() && crews.isEmpty()

    fun person(userId: String): RosterMember? = (room + crews).firstOrNull { it.userId == userId }

    companion object {
        /** [roster] is in the order they joined. */
        fun of(roster: List<RosterMember>, crews: List<Crew>, selfUserId: String?): AskPeople {
            val others = roster.filter { it.userId != selfUserId }
            val (here, away) = others.partition { it.connected }
            val seated = roster.mapTo(HashSet()) { it.userId }.also { if (selfUserId != null) it += selfUserId }
            val outside = crews.flatMap { it.brief.people }
                .filter { it.joinedAt != null && !it.asked && it.userId !in seated }
                .distinctBy { it.userId }
            return AskPeople(everyone = here.isNotEmpty(), room = away + here, crews = outside.map { it.askFace() })
        }

        /** Who has the menu (A4): a host or a solver, while the puzzle is being solved, on any of its clues. */
        fun isOffered(isSeated: Boolean, status: GameStatus): Boolean = isSeated && status == GameStatus.ONGOING

        /** What Show everyone here points at (A7): the reader's own square when the held clue's word holds it, else
         *  the word's first empty square, always in the clue's own direction. */
        fun called(clue: FlareClue, from: GridSelection, filled: Set<Int>): GridSelection =
            if (from.cell in clue.cells) GridSelection(from.cell, clue.isAcross) else clue.entrance(filled)

        /** The faces beside the line that says the room was called (A8): whoever of the room is away, the most
         *  recently here first. [departed] is who this phone saw leave, the last of them first; whoever was away
         *  before that follows in the order they joined. */
        fun away(roster: List<RosterMember>, departed: List<String>, selfUserId: String?): List<RosterMember> {
            val away = roster.filter { !it.connected && it.userId != selfUserId }
            return departed.mapNotNull { id -> away.firstOrNull { it.userId == id } } + away.filter { it.userId !in departed }
        }
    }
}
