// The clue list through the real RoomScreen (design/solve/UX.md, "The clue list"): it comes down from the clue slot
// over the keys and leaves the board alone, opens at the current clue, lands a press on the word's first empty square,
// and goes by a press on the slot, the way back, a drag up on the slot, and a drag up on the list at its last row.
// Every press goes through the room's own pointer input under Robolectric.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role as SeatRole
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
class RoomClueListTests {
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
    fun theListStandsOverTheKeys_underTheSlot_andTheBoardStaysWhereItIs() {
        open()
        val board = board().getBoundsInRoot()
        val slot = closedSlot().getBoundsInRoot()
        tap(closedSlot())
        assertEquals(board, board().getBoundsInRoot())
        assertEquals("the slot keeps its top edge", slot.top, openSlot().getBoundsInRoot().top)
        assertTrue(row(1, "across").getBoundsInRoot().top >= slot.bottom)
        key("Q").assertDoesNotExist()
        tap(openSlot())
        key("Q").assertExists()
        assertTrue(rows().fetchSemanticsNodes().isEmpty())
    }

    /** 9 Down is the last of eighteen rows. */
    @Test
    fun itOpensAtTheCurrentClue_ofTheDirectionSolvedIn() {
        open(GridSelection(8, isAcross = false))
        tap(closedSlot())
        row(9, "down").assertIsDisplayed()
        assertEquals(Copy.solve.clueList.current, row(9, "down").fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription))
    }

    @Test
    fun aPressedRow_landsOnTheWordsFirstEmptySquare_andTheListGoes() {
        open(filled = mapOf(9 to "A", 10 to "B"))
        tap(closedSlot())
        tap(row(2, "across"))
        assertEquals(gridCursorDescription(row = 2, column = 3, letter = null, isAcross = true), board().fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription))
        closedSlot().assertExists()
        assertTrue(rows().fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun theWayBackClosesTheList_andNotTheRoom() {
        open()
        tap(closedSlot())
        scenario!!.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        compose.waitForIdle()
        closedSlot().assertExists()
        key("Q").assertExists()
    }

    @Test
    fun theSlotIsPulledDownToOpen_andUpToClose() {
        open()
        drag(closedSlot(), by = 200.dp.value)
        openSlot().assertExists()
        drag(openSlot(), by = -200.dp.value)
        closedSlot().assertExists()
        // A little way and slowly is not meant.
        drag(closedSlot(), by = 30f)
        closedSlot().assertExists()
        assertTrue(rows().fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun anUpwardDragScrollsTheList_andAtItsLastRowTakesIt() {
        open()
        tap(closedSlot())
        drag(row(1, "across"), by = -120f)
        openSlot().assertExists()
        // To the end, and then past it.
        repeat(8) { if (openSlots().fetchSemanticsNodes().isNotEmpty()) dragOverKeys(by = -180f) }
        closedSlot().assertExists()
    }

    private fun board() = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 9, rows = 9)))
    private fun closedSlot() = compose.onNode(hasStateDescription(Copy.solve.clueList.show))
    private fun openSlot() = compose.onNode(hasStateDescription(Copy.solve.clueList.hide))
    private fun openSlots() = compose.onAllNodes(hasStateDescription(Copy.solve.clueList.hide))
    private fun key(label: String) = compose.onNode(hasContentDescription(label) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
    private fun row(number: Int, direction: String) =
        compose.onNode(hasContentDescription(Copy.solve.speech.clue(label = Copy.solve.clueName(number = number, direction = direction), clue = prose(number, direction))) and isRow)

    /** A row and not the slot, whose words can be the same. */
    private val isRow = SemanticsMatcher("is a row") { node ->
        node.config.getOrNull(SemanticsProperties.StateDescription).let { it != Copy.solve.clueList.show && it != Copy.solve.clueList.hide }
    }
    private fun rows() = compose.onAllNodes(SemanticsMatcher("a clue's row") { node ->
        node.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty().any { it.contains("Clue of") }
    } and isRow)

    private fun tap(node: androidx.compose.ui.test.SemanticsNodeInteraction) {
        node.performTouchInput { click() }
        compose.waitForIdle()
    }

    /** Slowly, so that only how far it goes counts. In dp, down the screen. */
    private fun drag(node: androidx.compose.ui.test.SemanticsNodeInteraction, by: Float) {
        node.performTouchInput { swipe(center, center + Offset(0f, by * density), durationMillis = 2_000) }
        compose.waitForIdle()
    }

    private fun dragOverKeys(by: Float) {
        val screen = compose.onRoot().getBoundsInRoot()
        compose.onRoot().performTouchInput {
            val at = Offset(centerX, (screen.height.value - 60f) * density)
            swipe(at, at + Offset(0f, by * density), durationMillis = 2_000)
        }
        compose.waitForIdle()
    }

    private fun open(at: GridSelection = GridSelection(0, isAcross = true), filled: Map<Int, String> = emptyMap()) {
        val board = Board(
            seq = 1, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null,
            cells = List(81) { cell -> filled[cell]?.let { Cell(it, "me") } ?: Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = listOf(Participant("me", "You", "#6F66D4", SeatRole.SOLVER, connected = true)),
            cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
        )
        val store = GameStore().also { it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", SeatRole.SOLVER), board))) }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { RoomScreen(store = store, puzzle = PUZZLE, roomName = "Clues", landing = RoomLanding(at)) }
        }
        compose.waitForIdle()
    }

    private companion object {
        fun prose(number: Int, direction: String) = "Clue of $number $direction"

        /** A 9 by 9 open square: nine words each way. */
        val PUZZLE = ClientPuzzle(
            rows = 9, cols = 9, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = (0 until 9).map { row -> Clue(row + 1, prose(row + 1, "across"), (0 until 9).map { row * 9 + it }) },
                down = (0 until 9).map { col -> Clue(col + 1, prose(col + 1, "down"), (0 until 9).map { it * 9 + col }) },
            ),
        )
    }
}
