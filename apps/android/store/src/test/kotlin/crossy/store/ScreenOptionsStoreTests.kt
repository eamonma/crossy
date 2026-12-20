// The room's screen options in the store (PROTOCOL.md §4, §9b): what the room's TV shows on demand.
// A snapshot replaces them from `board.screenOptions` (absent reads as both off), a notice replaces
// them as it arrives, and a member's flip shows at once and is sent; the next notice or snapshot is
// the room's answer and wins. Twin of apps/web/src/store/screenOptions.store.test.ts and apps/ios
// ScreenOptionsStoreTests.

package crossy.store

import crossy.protocol.Board
import crossy.protocol.BoardScreenOptions
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.Cursor
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ScreenOptionsMessage
import crossy.protocol.ServerMessage
import crossy.protocol.SetScreenOptionsMessage
import crossy.protocol.SyncMessage
import crossy.protocol.WelcomeMessage
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ScreenOptionsStoreTests {
    private fun board(status: GameStatus = GameStatus.ONGOING, options: BoardScreenOptions = BoardScreenOptions.OFF) = Board(
        seq = 0,
        status = status,
        firstFillAt = null,
        completedAt = if (status == GameStatus.COMPLETED) "2026-07-07T19:30:00Z" else null,
        abandonedAt = null,
        cells = List(4) { Cell(null, null) },
        checkedWrongCells = emptyList(),
        checkCount = 0,
        participants = listOf(Participant("u1", "Me", "#7F77DD", Role.SOLVER, connected = true)),
        cursors = emptyList<Cursor>(),
        recentCommandIds = emptyList(),
        stats = null,
        screenOptions = options,
    )

    private fun welcome(status: GameStatus = GameStatus.ONGOING, options: BoardScreenOptions = BoardScreenOptions.OFF) =
        ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("u1", Role.SOLVER), board(status, options)))

    private fun notice(openClues: Boolean, joinCode: Boolean, inviteCode: String? = null) =
        ServerMessage.ScreenOptions(ScreenOptionsMessage(openClues, joinCode, inviteCode))

    @Test
    fun bothOffBeforeAnySnapshotAndWhenASnapshotOmitsThem_PROTOCOL9b() {
        val store = GameStore()
        assertEquals(BoardScreenOptions.OFF, store.render.value.screenOptions)
        store.receive(welcome())
        assertEquals(BoardScreenOptions.OFF, store.render.value.screenOptions)
    }

    @Test
    fun aSnapshotReplacesThemTheInviteCodeWithThem_PROTOCOL4() {
        val store = GameStore()
        val on = BoardScreenOptions(openClues = true, joinCode = true, inviteCode = "QX7RM2KD")
        store.receive(welcome(options = on))
        assertEquals(on, store.render.value.screenOptions)
        store.receive(ServerMessage.Sync(SyncMessage(board())))
        assertEquals(BoardScreenOptions.OFF, store.render.value.screenOptions, "a later snapshot without them is both off")
    }

    @Test
    fun aNoticeReplacesThemAsItArrives_PROTOCOL9b() {
        val store = GameStore()
        store.receive(welcome())
        store.receive(notice(openClues = true, joinCode = false))
        assertEquals(BoardScreenOptions(openClues = true, joinCode = false), store.render.value.screenOptions)
        assertEquals(0, store.render.value.seq, "never sequenced")
    }

    @Test
    fun aFlipShowsAtOnceSendsOnlyItsFlagAndTheRoomsAnswerWins_PROTOCOL9b() {
        val store = GameStore()
        store.receive(welcome())
        store.setScreenOptions(joinCode = true)
        assertEquals(ClientMessage.SetScreenOptions(SetScreenOptionsMessage(joinCode = true)), store.outbox.last())
        assertTrue(store.render.value.screenOptions.joinCode)
        assertFalse(store.render.value.screenOptions.openClues)
        // Someone else turned the join code off before this flip landed: the notice wins.
        store.receive(notice(openClues = false, joinCode = false))
        assertFalse(store.render.value.screenOptions.joinCode)
    }

    @Test
    fun turningTheJoinCodeOffDropsTheInviteCode_PROTOCOL9b() {
        val store = GameStore()
        store.receive(welcome(options = BoardScreenOptions(openClues = false, joinCode = true, inviteCode = "QX7RM2KD")))
        store.setScreenOptions(openClues = true)
        assertEquals("QX7RM2KD", store.render.value.screenOptions.inviteCode, "the code stays while the join code does")
        store.setScreenOptions(joinCode = false)
        assertNull(store.render.value.screenOptions.inviteCode)
    }

    @Test
    fun refusedBeforeTheFirstSnapshotAndOutsideAnOngoingGame_PROTOCOL9b() {
        val store = GameStore()
        store.setScreenOptions(openClues = true)
        assertEquals(emptyList<ClientMessage>(), store.outbox)
        store.receive(welcome(status = GameStatus.COMPLETED))
        store.setScreenOptions(openClues = true)
        assertEquals(emptyList<ClientMessage>(), store.outbox)
        assertFalse(store.render.value.screenOptions.openClues)
    }

    @Test
    fun aFlipWithNeitherFlagSendsNothing_PROTOCOL9b() {
        val store = GameStore()
        store.receive(welcome())
        store.setScreenOptions()
        assertEquals(emptyList<ClientMessage>(), store.outbox)
    }
}
