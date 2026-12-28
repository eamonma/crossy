// Being asked, through the store (PROTOCOL.md section 12h; design/solve/ASKING.md A8, A14, A15): a pure
// fan-out. No snapshot carries an ask, so the store holds none and says only that a `welcome` has landed.
// Twin of apps/ios AskStoreTests.

package crossy.store

import crossy.protocol.AskedNotice
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.PlayerConnectedMessage
import crossy.protocol.PlayerDisconnectedMessage
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class AskStoreTests {
    private fun welcome(vararg people: String): ServerMessage = ServerMessage.Welcome(
        WelcomeMessage(
            1, WelcomeMessage.SelfIdentity("me", Role.SOLVER),
            Board(
                seq = 0, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null,
                cells = List(20) { Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
                participants = people.map { Participant(it, it, "#123456", Role.SOLVER, connected = true) },
                cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
            ),
        ),
    )

    @Test
    fun anAskIsHandedOn_andNothingElseMoves_A14() = runTest(UnconfinedTestDispatcher()) {
        val store = GameStore()
        val asked = mutableListOf<AskedNotice>()
        backgroundScope.launch { store.asked.toList(asked) }
        store.receive(welcome("leon"))
        val before = store.render.value
        val sent = store.outbox.size
        val notice = AskedNotice("leon", ClueName(36, Direction.DOWN), "2026-12-27T20:00:00.000Z")
        store.receive(ServerMessage.Asked(notice))
        assertEquals(listOf(notice), asked)
        assertEquals(before, store.render.value)
        assertEquals(sent, store.outbox.size)
    }

    @Test
    fun everyWelcomeIsCounted_soTheAsksAreReadAgain_A15() {
        val store = GameStore()
        assertEquals(0, store.welcomes.value)
        store.receive(welcome())
        store.receive(welcome())
        assertEquals(2, store.welcomes.value)
    }

    @Test
    fun whoeverLeftLast_isFirst_andNobodyWhoIsBack_A8() {
        val store = GameStore()
        store.receive(welcome("a", "b", "c"))
        for (id in listOf("a", "b", "c", "a")) store.receive(ServerMessage.PlayerDisconnected(PlayerDisconnectedMessage(id)))
        assertEquals(listOf("a", "c", "b"), store.departed)
        store.receive(ServerMessage.PlayerConnected(PlayerConnectedMessage("c", "c", "#123456", Role.SOLVER)))
        assertEquals(listOf("a", "b"), store.departed)
    }
}
