// The Rooms list's reads (PROTOCOL.md section 12): the first page, the pages after it, and the read made
// when the person comes back to the app, which brings every room on screen up to date without taking any
// of them away.

package crossy.app

import crossy.api.ApiPage
import crossy.api.CrossyApiError
import crossy.protocol.APIErrorEnvelope
import crossy.protocol.GameSummary
import crossy.protocol.Role
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class RoomsListTests {
    private fun game(day: Int, completedAt: String? = null) = GameSummary(
        gameId = "g$day",
        name = null,
        role = Role.SOLVER,
        createdAt = at(day),
        createdBy = "u1",
        memberCount = 1,
        puzzle = GameSummary.PuzzleRef(puzzleId = "p1", rows = 15, cols = 15, title = null),
        completedAt = completedAt,
    )

    private fun at(day: Int) = "2026-07-%02dT00:00:00.000Z".format(day)

    /** The account's rooms, two to a page, newest first. */
    private inner class Server(var games: List<GameSummary>) {
        val asked = ArrayList<String?>()
        var fails: Throwable? = null
        var gate: CompletableDeferred<Unit>? = null

        suspend fun page(before: String?): ApiPage<GameSummary> {
            asked += before
            val rows = games.filter { before == null || it.createdAt < before }.take(2)
            gate?.await()
            fails?.let { throw it }
            return ApiPage(rows, if (rows.size < 2) null else rows.last().createdAt)
        }
    }

    private fun list(server: Server) = RoomsList(server::page)

    private val RoomsList.ids get() = rows.map { it.gameId }

    @Test
    fun `coming back reads the rooms again, so a game friends finished is finished`() = runBlocking {
        val server = Server(listOf(game(2), game(1)))
        val rooms = list(server)
        rooms.load()
        server.games = listOf(game(2, completedAt = at(3)), game(1))
        rooms.returned()
        assertEquals(at(3), rooms.rows.first { it.gameId == "g2" }.completedAt)
        assertFalse(rooms.isRefreshing, "nobody pulled the list")
    }

    @Test
    fun `coming back keeps the later pages on screen, and reads them again too`() = runBlocking {
        val server = Server((6 downTo 1).map { game(it) })
        val rooms = list(server)
        rooms.load()
        rooms.more()
        assertEquals(listOf("g6", "g5", "g4", "g3"), rooms.ids)
        server.games = listOf(game(7)) + (6 downTo 1).map { game(it, completedAt = if (it == 4) at(8) else null) }
        rooms.returned()
        assertEquals(listOf("g7", "g6", "g5", "g4"), rooms.ids)
        assertEquals(at(8), rooms.rows.last().completedAt)
        rooms.more()
        assertEquals(listOf("g7", "g6", "g5", "g4", "g3", "g2"), rooms.ids)
    }

    @Test
    fun `a return with no connection says so and takes nothing away`() = runBlocking {
        val server = Server(listOf(game(2), game(1)))
        val rooms = list(server)
        rooms.load()
        server.fails = CrossyApiError.Api(500, APIErrorEnvelope(error = "INTERNAL", message = "prose"))
        rooms.returned()
        assertEquals(listOf("g2", "g1"), rooms.ids)
        assertEquals("INTERNAL", rooms.failure?.code)
        server.fails = null
        rooms.returned()
        assertNull(rooms.failure)
    }

    @Test
    fun `leaving again before the answer is no failure`() = runBlocking {
        val server = Server(listOf(game(2), game(1)))
        val rooms = list(server)
        rooms.load()
        server.gate = CompletableDeferred()
        val read = launch { rooms.returned() }
        yield()
        read.cancelAndJoin()
        assertNull(rooms.failure)
        assertEquals(listOf("g2", "g1"), rooms.ids)
    }

    @Test
    fun `a page asked for before a return is not put under the list the return brought`() = runBlocking {
        val server = Server((6 downTo 1).map { game(it) })
        val rooms = list(server)
        rooms.load()
        val gate = CompletableDeferred<Unit>()
        server.gate = gate
        val more = launch { rooms.more() }
        yield()
        server.gate = null
        server.games = listOf(game(8), game(7)) + server.games
        rooms.returned()
        gate.complete(Unit)
        more.join()
        assertEquals(listOf("g8", "g7"), rooms.ids, "each room once, and none skipped")
        rooms.more()
        assertEquals(listOf("g8", "g7", "g6", "g5"), rooms.ids)
    }

    @Test
    fun `the last page ends the list`() = runBlocking {
        val server = Server(listOf(game(3), game(2), game(1)))
        val rooms = list(server)
        rooms.load()
        rooms.more()
        rooms.more()
        assertEquals(listOf("g3", "g2", "g1"), rooms.ids)
        assertEquals(2, server.asked.size)
    }
}
