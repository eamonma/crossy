// What a crew with no server has solved, for the labs and the tests (debug builds only): so many puzzles, laid and listed
// as the server lays and lists them, a page at a time. From forty on one of them joined the crew late. The twin of iOS
// LabSolved.

package crossy.ui.crews

import crossy.protocol.CrewGames
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleSolved
import crossy.protocol.CrewTiles
import crossy.ui.floor.FloorFixture
import java.time.Instant

/** [people] are the first four of the crew. */
class LabSolved(count: Int, people: List<CrewPerson>, now: Instant = FloorFixture.NOW) {
    private val answer = FloorFixture.answer(count, people.take(4), now)

    /** The last solved first. */
    private val tiles = answer.tiles.values.sortedByDescending { it.number }
    val last: String? get() = tiles.firstOrNull()?.completedAt

    fun games(before: String? = null, without: Set<String> = emptySet()): CrewGames {
        val rest = tiles.filter { (before == null || it.completedAt < before) && it.face.gameId !in without }
        val page = rest.take(GAMES).map { CrewPuzzleSolved(it.face, it.solve, it.completedAt, it.open, canRemovePuzzle = it.open) }
        return CrewGames(page, page.lastOrNull()?.completedAt?.takeIf { rest.size > page.size })
    }

    fun tiles(before: Int? = null): CrewTiles {
        val rest = tiles.filter { before == null || it.number < before }
        val page = rest.take(TILES)
        return CrewTiles(page, answer.stones, page.lastOrNull()?.number?.takeIf { rest.size > page.size })
    }

    private companion object {
        const val GAMES = 10
        const val TILES = 50
    }
}
