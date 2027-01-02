package crossy.ui

import crossy.finishsound.FinishGrid
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.GameCompletedMessage
import crossy.protocol.GameEnding
import crossy.protocol.GameStatus
import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.store.SyncState
import crossy.store.endgame.EndgameData
import crossy.ui.finishsound.FinishSound
import crossy.ui.finishsound.ToldPlayer
import kotlinx.coroutines.test.TestScope
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// What a finished room's board waits for, whatever order the answers come in, and that a finish is played for
// whoever saw it and nobody else (INV-3), now that an answer can say a game is over before its socket does.
// Twin of iOS FinishedOpeningTests.

class FinishedOpeningTests {
    private val at = "2026-12-20T20:21:40.000Z"
    private val play = EndgameData.Play(KeystrokesResponse(0.0, emptyList(), emptyList()), emptyList())

    /** A room's screen over its store, as RoomScreen folds the two. */
    private class Screen {
        val store = GameStore()
        var played = 0
        private val sound = FinishSound(ToldPlayer())
        val finish = RoomFinish(
            FinishGrid(1, 1, emptySet()), room = { store.render.value }, titles = { null }, isForReplay = { false }, TestScope(), haptics = { SolveHapticPlayer.NONE },
            onBegin = { played += 1 }, isStill = { false }, clock = { 0.0 },
        )

        fun look() = finish.look(ending = null, sound)

        fun hear(message: ServerMessage) {
            store.receive(message)
            look()
        }
    }

    private fun welcome(status: GameStatus) = ServerMessage.Welcome(
        WelcomeMessage(
            1, WelcomeMessage.SelfIdentity("me", Role.HOST),
            Board(
                seq = 4, status = status, firstFillAt = at, completedAt = at.takeIf { status == GameStatus.COMPLETED }, abandonedAt = null,
                cells = listOf(Cell("A", "me")), checkedWrongCells = emptyList(), checkCount = 0, participants = emptyList(), cursors = emptyList(),
                recentCommandIds = emptyList(), stats = null,
            ),
        ),
    )

    private val finish = ServerMessage.GameCompleted(GameCompletedMessage(seq = 5, at = at, stats = Stats(1, 1, 1, 0)))

    @Test
    fun `INV-3 a room told early that it is over never plays its finish`() {
        val screen = Screen()
        screen.look()
        screen.store.seed(GameEnding.Completed(at))
        screen.look()
        screen.hear(welcome(GameStatus.COMPLETED))
        assertEquals(0, screen.played)
        assertFalse(screen.finish.sawSolve)
    }

    @Test
    fun `INV-3 nor does one that ended between the answer and the welcome`() {
        val screen = Screen()
        screen.store.seed(GameEnding.Ongoing)
        screen.look()
        screen.hear(welcome(GameStatus.COMPLETED))
        assertEquals(0, screen.played)
    }

    @Test
    fun `INV-3 a finish seen live is played once`() {
        val screen = Screen()
        screen.store.seed(GameEnding.Ongoing)
        screen.look()
        screen.hear(welcome(GameStatus.ONGOING))
        assertTrue(screen.finish.sawSolve, "before the finish, so its first frame knows")
        screen.hear(finish)
        screen.look()
        assertEquals(1, screen.played)
    }

    @Test
    fun `INV-3 the welcome wins, so a room wrongly said to be over still plays its finish`() {
        val screen = Screen()
        screen.store.seed(GameEnding.Completed(at))
        screen.look()
        screen.hear(welcome(GameStatus.ONGOING))
        assertEquals(GameStatus.ONGOING, screen.store.render.value.status)
        assertNull(screen.store.render.value.completedAt)
        assertEquals(0, screen.played)
        screen.hear(finish)
        assertEquals(1, screen.played)
    }

    private fun opening(
        status: RoomStatus = RoomStatus.COMPLETED, sync: SyncState = SyncState.LIVE, sawSolve: Boolean = false, unsaid: Boolean = false,
        data: EndgameData = play, analysis: Boolean = false, saidWho: Boolean = false,
    ) = FinishedOpening(status, sync, sawSolve, unsaid, data, analysis, saidWho)

    @Test
    fun `the letters wait for their colours`() {
        assertTrue(opening(sync = SyncState.CONNECTING).boardWaits, "everyone's colours come with the welcome")
        assertEquals(EndgameData.Loading, opening(sync = SyncState.CONNECTING).drawn)
        assertTrue(opening(data = EndgameData.Loading).boardWaits, "and whose square is whose with the play log")
        assertFalse(opening(analysis = true).boardWaits)
        assertTrue(opening(data = EndgameData.List(emptyList()), analysis = true).boardWaits, "or with the analysis, without the log")
        assertFalse(opening(data = EndgameData.List(emptyList())).boardWaits)
        assertFalse(opening(data = EndgameData.Rest).boardWaits, "nothing more is coming")
    }

    @Test
    fun `the first answer's names and colours draw the play before the welcome, and nothing else`() {
        val early = opening(sync = SyncState.CONNECTING, saidWho = true)
        assertFalse(early.boardWaits)
        assertEquals(play, early.drawn)
        assertTrue(early.copy(data = EndgameData.Loading).boardWaits)
        // Without the play log the letters are the welcome's.
        for (data in listOf(EndgameData.List(emptyList()), EndgameData.Rest)) {
            assertTrue(early.copy(data = data).boardWaits)
            assertEquals(EndgameData.Loading, early.copy(data = data).drawn)
        }
    }

    @Test
    fun `who is who is said when everybody is named and coloured`() {
        fun seat(id: String, name: String, color: String) = Participant(id, name, color, Role.SOLVER, connected = false)
        val me = seat("me", "Ada", "#3E63DD")
        assertTrue(FinishedOpening.saysWho(listOf(me, seat("g", "Grace", "#E5484D")), "me"))
        assertFalse(FinishedOpening.saysWho(listOf(me, seat("g", "Grace", "")), "me"))
        assertFalse(FinishedOpening.saysWho(listOf(me, seat("g", "", "#E5484D")), "me"))
        assertFalse(FinishedOpening.saysWho(emptyList(), "me"))
        assertFalse(FinishedOpening.saysWho(listOf(me), null), "whose page it is, too")
        assertFalse(FinishedOpening.saysWho(listOf(me), "somebody else"))
    }

    @Test
    fun `INV-3 a finish seen live holds nothing back`() {
        assertFalse(opening(sawSolve = true, data = EndgameData.Loading, analysis = true).boardWaits)
        assertFalse(opening(sync = SyncState.RECONNECTING, sawSolve = true, data = EndgameData.Loading).isBare)
    }

    @Test
    fun `a room nobody has spoken for is its board alone`() {
        val unsaid = opening(RoomStatus.ONGOING, SyncState.CONNECTING, unsaid = true, data = EndgameData.Loading)
        assertTrue(unsaid.isBare)
        assertFalse(unsaid.copy(sync = SyncState.LIVE).isBare)
        assertFalse(unsaid.copy(endingUnsaid = false).isBare, "one that has is a solve")
        assertFalse(opening(RoomStatus.ABANDONED, SyncState.CONNECTING, data = EndgameData.Loading).isBare)
    }
}
