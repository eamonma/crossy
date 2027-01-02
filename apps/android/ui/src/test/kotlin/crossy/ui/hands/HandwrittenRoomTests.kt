// A handwritten letter in the real RoomScreen (D54): a press says what it was read as, beside its square, and TalkBack
// reads the letter as it reads any other.

package crossy.ui.hands

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.GridCamera
import crossy.ui.GridModule
import crossy.ui.RoomScreen
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.gridCursorDescription
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
class HandwrittenRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(
            android.content.ComponentName(context, ComponentActivity::class.java),
        )
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    @Test
    fun aPressSaysWhatTheLetterWasReadAs_andTheNextOnePutsItAway() {
        open()
        assertEquals(0, readings())
        tap(4)
        assertEquals(1, readings())
        tap(4)
        assertEquals(0, readings())
        tap(4)
        tap(8)
        assertEquals("a typed letter says itself", 0, readings())
    }

    @Test
    fun aReadingGoesByItself() {
        open()
        tap(4)
        compose.mainClock.advanceTimeBy(HandAsked.STANDS_MS + 500)
        compose.waitForIdle()
        assertEquals(0, readings())
    }

    @Test
    fun talkBackReadsTheLetter() {
        open()
        tap(4)
        val said = board().fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription)
        assertEquals(gridCursorDescription(row = 2, column = 2, letter = "B", isAcross = true), said)
    }

    /** The reading is not in the merged tree, which is TalkBack's: the board says the letter there. */
    private fun readings(): Int = compose.onAllNodes(androidx.compose.ui.test.hasTestTag(HAND_READING_TAG), useUnmergedTree = true).fetchSemanticsNodes().size

    private fun board() = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))

    private fun tap(cell: Int) {
        val size = board().fetchSemanticsNode().size
        val d = ApplicationProvider.getApplicationContext<android.app.Application>().resources.displayMetrics.density
        val cam = GridCamera.initial(size.width / d, size.height / d, 3, 3)
        val side = GridModule.UNIT * cam.scale
        board().performTouchInput { click(Offset((cam.offsetX + (cell % 3 + 0.5f) * side) * d, (cam.offsetY + (cell / 3 + 0.5f) * side) * d)) }
        compose.waitForIdle()
    }

    private fun open() {
        val written = mapOf(4 to Cell("B", "bee", h = downStroke()), 8 to Cell("C", "bee"))
        val board = Board(
            seq = 1, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null,
            cells = List(9) { written[it] ?: Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = listOf(Participant("me", "You", "#6F66D4", Role.SOLVER, connected = true), Participant("bee", "Bee", "#DE5722", Role.SOLVER, connected = true)),
            cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
        )
        val store = GameStore().also { it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", Role.SOLVER), board))) }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity { it.setContent { RoomScreen(store = store, puzzle = PUZZLE, roomName = "Hands") } }
        compose.waitForIdle()
    }

    private companion object {
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = listOf(Clue(1, "One", listOf(0, 1, 2)), Clue(4, "Four", listOf(3, 4, 5)), Clue(5, "Five", listOf(6, 7, 8))),
                down = listOf(Clue(1, "One", listOf(0, 3, 6)), Clue(2, "Two", listOf(1, 4, 7)), Clue(3, "Three", listOf(2, 5, 8))),
            ),
        )
    }
}
