// The flare through the store (PROTOCOL.md §5, §6, §9; design/solve/FLARE.md): a stateless send
// beside react and a pure fan-out beside reactions. The store keeps nothing for a flare: no snapshot
// carries one, and it never moves a cursor, the sender's included. The send is gated where the wire
// would drop it anyway (F2: a host or solver, an ongoing game), so a well-behaved phone never spends
// a frame the session refuses.

package crossy.store

import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.FlareMessage
import crossy.protocol.FlareNotice
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class FlareRelayTests {
    private fun board(status: GameStatus = GameStatus.ONGOING, selfRole: Role = Role.SOLVER): Board = Board(
        seq = 2,
        status = status,
        firstFillAt = null,
        completedAt = null,
        abandonedAt = null,
        cells = List(20) { Cell(null, null) },
        checkedWrongCells = emptyList(),
        checkCount = 0,
        participants = listOf(
            Participant("me", "Me", "#6F66D4", selfRole, connected = true),
            Participant("u2", "Mara", "#DE5722", Role.SOLVER, connected = true),
        ),
        cursors = listOf(Cursor("u2", 3, Direction.ACROSS)),
        recentCommandIds = emptyList(),
        stats = null,
    )

    private fun welcome(board: Board, role: Role = Role.SOLVER): ServerMessage =
        ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", role), board))

    private fun TestScope.collectFlares(store: GameStore): MutableList<FlareEvent> {
        val received = mutableListOf<FlareEvent>()
        backgroundScope.launch { store.flares.toList(received) }
        return received
    }

    // --- The send (F4, F2) ---

    @Test
    fun flareSendsTheFrameAndMovesNoCursor_F4() {
        val store = GameStore()
        store.receive(welcome(board()))
        store.moveCursor(1, Direction.ACROSS)
        val sent = store.outbox.size

        store.flare(7, Direction.DOWN)

        assertEquals(listOf<ClientMessage>(ClientMessage.Flare(FlareMessage(7, Direction.DOWN))), store.outbox.drop(sent))
        assertTrue(store.render.value.overlay.isEmpty(), "a flare never enters the overlay")
    }

    @Test
    fun flareIsRefusedBeforeTheFirstWelcome_PROTOCOL7() {
        val store = GameStore()
        store.flare(0, Direction.ACROSS)
        assertTrue(store.outbox.isEmpty())
    }

    @Test
    fun flareIsRefusedOutsideAnOngoingGame_F2() {
        for (status in listOf(GameStatus.COMPLETED, GameStatus.ABANDONED)) {
            val store = GameStore()
            store.receive(welcome(board(status = status)))
            store.flare(3, Direction.ACROSS)
            assertTrue(store.outbox.none { it is ClientMessage.Flare }, "$status takes no flare")
        }
    }

    @Test
    fun aSpectatorSendsNoFlare_F2() {
        val store = GameStore()
        store.receive(welcome(board(selfRole = Role.SPECTATOR), role = Role.SPECTATOR))
        store.flare(3, Direction.ACROSS)
        assertTrue(store.outbox.none { it is ClientMessage.Flare })
    }

    @Test
    fun flareIsNotHeldOrResentAcrossAReconnect_PROTOCOL9() {
        val store = GameStore()
        store.receive(welcome(board()))
        store.connectionLost()
        store.flare(3, Direction.ACROSS)
        assertTrue(store.outbox.none { it is ClientMessage.Flare }, "a call made while reconnecting is dropped, never queued")
        store.receive(welcome(board()))
        assertTrue(store.outbox.none { it is ClientMessage.Flare }, "nothing re-sends a flare after the welcome")
    }

    // --- The fan-out (F7, F16) ---

    @Test
    fun inboundFlarePublishesToTheStream_F7() = runTest(UnconfinedTestDispatcher()) {
        val store = GameStore()
        val received = collectFlares(store)
        store.receive(welcome(board()))

        store.receive(ServerMessage.Flare(FlareNotice("u2", 12, Direction.DOWN)))

        assertEquals(listOf(FlareEvent("u2", 12, Direction.DOWN)), received)
    }

    @Test
    fun inboundFlareChangesNoStoreState_F7() = runTest(UnconfinedTestDispatcher()) {
        val store = GameStore()
        collectFlares(store)
        store.receive(welcome(board()))
        store.placeLetter(1, "A")
        val before = store.render.value
        val sent = store.outbox.size

        store.receive(ServerMessage.Flare(FlareNotice("u2", 12, Direction.DOWN)))

        assertEquals(before, store.render.value, "the sender's cursor and every other render fact stand")
        assertEquals(Cursor("u2", 3, Direction.ACROSS), store.render.value.cursors["u2"])
        assertEquals(sent, store.outbox.size, "a flare is answered with nothing")
    }
}
