// What a dropped socket does to the outbound queue (PROTOCOL.md §7, §8; INV-10). A frame queued for
// a socket that has closed never rides the next one: the next socket's first frames are the reconnect
// welcome's re-sends, oldest pending write first. Otherwise a write made during backoff reaches the
// server ahead of an older pending write to the same cell, the server applies the older one last,
// drops the newer one's re-send as a duplicate, and the older letter stands.

package crossy.store

import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.ErrorCode
import crossy.protocol.ErrorMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ReconnectOutboxTests {
    private fun welcome(seq: Int, recent: List<String> = emptyList()) = ServerMessage.Welcome(
        WelcomeMessage(
            1,
            WelcomeMessage.SelfIdentity("me", Role.SOLVER),
            Board(
                seq = seq,
                status = GameStatus.ONGOING,
                firstFillAt = null,
                completedAt = null,
                abandonedAt = null,
                cells = List(6) { Cell(null, null) },
                checkedWrongCells = emptyList(),
                checkCount = 0,
                participants = listOf(Participant("me", "Me", "#7F77DD", Role.SOLVER, connected = true, avatarUrl = null)),
                cursors = emptyList<Cursor>(),
                recentCommandIds = recent,
                stats = null,
            ),
        ),
    )

    private fun writes(store: GameStore): List<String> =
        store.outbox.filterIsInstance<ClientMessage.PlaceLetter>().map { it.message.commandId }

    @Test
    fun aWriteDuringBackoffWaitsForTheWelcomeAndFollowsTheOlderPendingWrite_PROTOCOL8_INV10() {
        val store = GameStore().apply { receive(welcome(4)) }
        store.placeLetter(0, "A", commandId = "older")
        store.connectionLost()
        store.placeLetter(0, "B", commandId = "newer")

        assertTrue(store.outbox.isEmpty(), "nothing is queued for a socket that does not exist yet")
        assertEquals("B", store.render.value.renderValue(0), "the newer write still renders at once")

        store.receive(welcome(4))
        assertEquals(listOf("older", "newer"), writes(store))
    }

    @Test
    fun framesQueuedForADeadSocketAreDiscarded_PROTOCOL7() {
        val store = GameStore().apply { receive(welcome(4)) }
        store.placeLetter(0, "A", commandId = "older")
        store.moveCursor(1, Direction.ACROSS)
        store.connectionLost()

        assertTrue(store.outbox.isEmpty())
        store.moveCursor(2, Direction.ACROSS)
        store.heartbeat()
        assertTrue(store.outbox.isEmpty(), "presence has nowhere to go while reconnecting")

        store.receive(welcome(4))
        assertEquals(listOf("older"), writes(store), "the overlay, not the dead queue, carries the write")
    }

    @Test
    fun aFatalErrorDiscardsFramesForTheClosingSocket_PROTOCOL7_PROTOCOL11() {
        val store = GameStore().apply { receive(welcome(4)) }
        store.placeLetter(0, "A", commandId = "older")
        store.receive(ServerMessage.Error(ErrorMessage(ErrorCode.INTERNAL, "restart", fatal = true)))
        store.placeLetter(0, "B", commandId = "newer")

        assertTrue(store.outbox.isEmpty())
        store.receive(welcome(4))
        assertEquals(listOf("older", "newer"), writes(store))
    }

    @Test
    fun noProposalOrBallotIsTakenWhileReconnecting_PROTOCOL10() {
        val store = GameStore().apply { receive(welcome(4)) }
        store.connectionLost()
        store.checkPuzzle(commandId = "proposal")

        assertEquals(null, store.render.value.pendingVoteCommandId, "the controls stay free with no socket")
        assertTrue(store.outbox.isEmpty())
    }
}
