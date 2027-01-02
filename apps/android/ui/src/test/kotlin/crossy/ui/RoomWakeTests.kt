// When Crosstopher wakes on a room's board, and for how long, with no screen (RoomWake.kt). What he does then is
// vectors/crosstopher's, and in the room it is LiveFinishTests'.

package crossy.ui

import crossy.design.crosstopher.FinishWakeBeats
import crossy.design.crosstopher.WakeKind
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.GameStatus
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class RoomWakeTests {
    private val store = GameStore()
    private var seq = 1
    private var isStill = false
    private lateinit var wake: RoomWake

    /** Eight letters round one black square. Half is the fourth of them, and three quarters the sixth. */
    private fun room(letters: Set<Int>, game: String? = null, test: TestScope.() -> Unit) = runTest {
        welcome(letters)
        enter(game)
        test()
    }

    private fun TestScope.enter(game: String?) {
        wake = RoomWake(store, GridGeometry.from(PUZZLE), game, backgroundScope, isStill = { isStill }, clock = { currentTime / 1000.0 })
        backgroundScope.launch { wake.follow() }
        runCurrent()
    }

    private fun welcome(letters: Set<Int>) = store.receive(
        ServerMessage.Welcome(
            WelcomeMessage(
                1, WelcomeMessage.SelfIdentity("me", Role.SOLVER),
                Board(
                    seq = ++seq, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(9) { if (it in letters) Cell("A", "me") else Cell(null, null) },
                    checkedWrongCells = emptyList(), checkCount = 0, participants = emptyList(), cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
                ),
            ),
        ),
    )

    private fun TestScope.fill(cell: Int, letter: String? = "A") {
        store.receive(ServerMessage.CellSet(CellSetMessage(++seq, cell, letter, "me", "c$seq", "2027-01-01T00:00:00Z")))
        runCurrent()
    }

    private fun TestScope.pass(seconds: Double) {
        advanceTimeBy((seconds * 1000).toLong())
        runCurrent()
    }

    @Test
    fun heGlancesAtTheWordThatGotThere_forASecond() = room(setOf(0, 1, 3)) {
        assertNull(wake.shown)
        fill(2)
        assertEquals(WakeKind.MILESTONE, wake.shown?.kind)
        assertEquals(BLOCK, wake.shown?.block)
        pass(FinishWakeBeats.duration(WakeKind.MILESTONE) - 0.05)
        assertEquals(WakeKind.MILESTONE, wake.shown?.kind)
        pass(0.1)
        assertNull(wake.shown)
    }

    /** They come by what was missed, and no word of it is anybody's. */
    @Test
    fun lettersThatComeAllAtOnceWakeNobody() = room(setOf(0)) {
        welcome(setOf(0, 1, 2, 3))
        runCurrent()
        assertNull(wake.shown)
    }

    @Test
    fun aGameSpendsAGlance_howeverOftenTheRoomIsEntered() = room(setOf(0, 1, 3), game = "spent") {
        fill(2)
        pass(2.0)
        fill(2, letter = null)
        enter("spent")
        fill(2)
        assertNull(wake.shown)
        fill(2, letter = null)
        enter("another")
        fill(2)
        assertEquals(WakeKind.MILESTONE, wake.shown?.kind)
    }

    @Test
    fun aFinishWakesHim_once_andHeIsAsleepAgain() = room(emptySet()) {
        wake.finished(5)
        assertEquals(WakeKind.FINISH, wake.shown?.kind)
        pass(FinishWakeBeats.DURATION + 0.05)
        assertNull(wake.shown)
        wake.finished(5)
        assertNull(wake.shown)
    }

    /** It came with a snapshot, which says nothing of who wrote what when. */
    @Test
    fun aFinishWithNoLastLetterWakesNobody() = room(emptySet()) {
        wake.finished(null)
        assertNull(wake.shown)
    }

    @Test
    fun aFinishCutsAGlanceShort_andAGlanceWaitsForNothing() = room(setOf(0, 1, 3)) {
        fill(2)
        pass(0.3)
        wake.finished(5)
        assertEquals(WakeKind.FINISH, wake.shown?.kind)
        pass(1.0)
        assertEquals(WakeKind.FINISH, wake.shown?.kind, "the glance's own end is not his")
        fill(5)
        fill(6)
        fill(8)
        assertEquals(WakeKind.FINISH, wake.shown?.kind)
    }

    /** Every time it lands, and not while he is up. */
    @Test
    fun theReplaysLastLetterWakesHimEachTime() = room(emptySet()) {
        wake.replayed(5)
        val first = wake.shown
        pass(2.0)
        wake.replayed(5)
        assertEquals(first, wake.shown)
        pass(FinishWakeBeats.DURATION)
        assertNull(wake.shown)
        wake.replayed(5)
        assertEquals(WakeKind.FINISH, wake.shown?.kind)
    }

    @Test
    fun withLessMotionHeSleeps_andAskedForHalfWayLiesDown() = room(setOf(0, 1, 3)) {
        wake.replayed(5)
        wake.lieDown()
        assertNull(wake.shown)
        isStill = true
        fill(2)
        wake.finished(5)
        wake.replayed(5)
        assertNull(wake.shown)
    }

    private companion object {
        const val BLOCK = 4
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = listOf(BLOCK), circles = emptyList(),
            clues = Clues(across = listOf(Clue(1, "Top", listOf(0, 1, 2)), Clue(4, "Foot", listOf(6, 7, 8))), down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Right", listOf(2, 5, 8)))),
        )
    }
}
