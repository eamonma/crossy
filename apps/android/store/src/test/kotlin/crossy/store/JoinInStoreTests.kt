// A spectator's Join in (PROTOCOL.md §12, `POST /games/{id}/role`). The session reseats the socket
// but announces nothing, so without a local seat the room keeps its spectator gates until the next
// snapshot. Twin of the iOS `GameStore.joinIn` behaviour.

package crossy.store

import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.Cursor
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class JoinInStoreTests {
    private fun store(selfRole: Role): GameStore = GameStore().apply {
        receive(
            ServerMessage.Welcome(
                WelcomeMessage(
                    1,
                    WelcomeMessage.SelfIdentity("me", selfRole),
                    Board(
                        seq = 3,
                        status = GameStatus.ONGOING,
                        firstFillAt = null,
                        completedAt = null,
                        abandonedAt = null,
                        cells = List(4) { Cell(null, null) },
                        checkedWrongCells = emptyList(),
                        checkCount = 0,
                        participants = listOf(
                            Participant("host", "Host", "#7F77DD", Role.HOST, connected = true, avatarUrl = null),
                            Participant("me", "Me", "#1D9E75", selfRole, connected = true, avatarUrl = null),
                        ),
                        cursors = emptyList<Cursor>(),
                        recentCommandIds = emptyList(),
                        stats = null,
                    ),
                ),
            ),
        )
    }

    private fun GameStore.selfRole(): Role? = render.value.participants.firstOrNull { it.userId == "me" }?.role

    @Test
    fun aConfirmedPromotionSeatsSelfAsASolverWithNoSocketFrame_PROTOCOL12_INV7() = runBlocking {
        val store = store(Role.SPECTATOR)
        store.joinIn { Role.SOLVER }
        assertEquals(Role.SOLVER, store.selfRole())
        assertEquals(Role.HOST, store.render.value.participants.first { it.userId == "host" }.role)
        assertEquals(listOf("host", "me"), store.render.value.connectedVoters, "a seated solver now votes")
    }

    @Test
    fun aRefusedPromotionLeavesTheSpectatorSeated_PROTOCOL12() {
        val store = store(Role.SPECTATOR)
        assertThrows(IllegalStateException::class.java) {
            runBlocking { store.joinIn { error("403") } }
        }
        assertEquals(Role.SPECTATOR, store.selfRole())
    }

    @Test
    fun onlyASpectatorAsks_PROTOCOL12() = runBlocking {
        val store = store(Role.SOLVER)
        var asked = false
        store.joinIn { asked = true; Role.SOLVER }
        assertFalse(asked)
        assertEquals(Role.SOLVER, store.selfRole())
    }
}
