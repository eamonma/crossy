// The Home Row room through the real RoomScreen (design/solve/UX.md): the verb row's keys (previous,
// the direction bar, next, pencil), the fan in the verb row, held Backspace (17.6), a hardware keyboard
// (design/solve/ACCESSIBILITY.md A8), and rule L2 at the view: a new clue moves neither the slot nor
// the board. The layout's numbers are SolveLayoutTests'; these pin the wiring around them, every press
// going through the keys' own pointer input under Robolectric.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.withKeyDown
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role as SeatRole
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.BoardNavigation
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
@OptIn(ExperimentalTestApi::class)
class RoomHomeRowTests {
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

    // MARK: The verb row

    @Test
    fun nextAndPreviousClueKeys_stepTheWordCycle_homeRow() {
        open(top = "")
        press(Copy.solve.nextClue)
        assertEquals(cursor(row = 2, column = 1, across = true), gridState())
        press(Copy.solve.previousClue)
        assertEquals(cursor(row = 1, column = 1, across = true), gridState())
    }

    @Test
    fun directionKey_switchesTheAxis_likeATapOnTheCurrentSquare_homeRow() {
        open(top = "")
        press(Copy.solve.directionKey.name)
        assertEquals(cursor(row = 1, column = 1, across = false), gridState())
        compose.onNode(hasContentDescription(Copy.solve.directionKey.name) and hasStateDescription(Copy.solve.direction.name(direction = "down")))
            .assertExists()
    }

    @Test
    fun pencilKey_inTheVerbRow_writesGuesses_D33() {
        val store = open(top = "")
        compose.onNode(hasContentDescription(Copy.solve.pencil.name) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Switch))
            .performClick()
        compose.waitForIdle()
        press("B")
        assertEquals("B", store.render.value.renderValue(0))
        assertTrue(store.render.value.renderPencil(0))
    }

    /** The fan opens in the verb row itself: the emoji keys take the verb keys' places, nothing rises
     *  over the board or the letters, and a tap on one fires and closes it. */
    @Test
    fun theFan_opensInTheVerbRow_andFiringClosesIt_homeRow() {
        val store = open(top = "")
        val verbTop = key(Copy.solve.nextClue).getBoundsInRoot().top
        press(Copy.room.reactions.react)
        val fire = compose.onNode(hasContentDescription(Copy.room.reactions.send(emoji = ReactionPolicy.defaultSet[0])))
        assertEquals(verbTop, fire.getBoundsInRoot().top)
        // The fired sticker animates on the wall clock, so the test clock steps frames by hand rather
        // than waiting for an idle the sticker never gives it.
        compose.mainClock.autoAdvance = false
        fire.performClick()
        repeat(30) { compose.mainClock.advanceTimeByFrame() }
        assertTrue(store.outbox.any { it is ClientMessage.React })
        key(Copy.solve.nextClue).assertExists()
        compose.onNode(hasContentDescription(Copy.room.reactions.send(emoji = ReactionPolicy.defaultSet[0]))).assertDoesNotExist()
    }

    // MARK: L2: clue length moves nothing

    @Test
    fun aNewClue_movesNeitherTheSlotNorTheBoard_L2() {
        open(top = "")
        val slot = compose.onNode(hasStateDescription(Copy.solve.clueList.show))
        val board = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))
        val slotBefore = slot.getBoundsInRoot()
        val boardBefore = board.getBoundsInRoot()
        press(Copy.solve.nextClue)
        assertEquals(slotBefore, slot.getBoundsInRoot())
        assertEquals(boardBefore, board.getBoundsInRoot())
    }

    // MARK: Held Backspace (17.6)

    /** A held key clears back through its word and stops at the word's start, never crossing into the
     *  previous word even with the crossing pref on; only a fresh press crosses. */
    @Test
    fun heldBackspace_repeatsThroughTheWord_andStopsAtItsStart_17_6() {
        val store = open(top = "CAT", prefs = BoardNavigation.NavigationPrefs.DEFAULT.copy(backspaceIntoPreviousWord = true))
        press(Copy.solve.nextClue)
        press("D")
        press("O")
        press("G")
        assertEquals(listOf("D", "O", "G"), row(store, 1))
        compose.mainClock.autoAdvance = false
        key(Copy.solve.keys.delete).performTouchInput { down(center) }
        compose.mainClock.advanceTimeBy(1_000)
        key(Copy.solve.keys.delete).performTouchInput { up() }
        compose.mainClock.autoAdvance = true
        compose.waitForIdle()
        assertEquals(listOf<String?>(null, null, null), row(store, 1))
        assertEquals(listOf("C", "A", "T"), row(store, 0))
    }

    // MARK: A hardware keyboard (A8)

    @Test
    fun hardwareKeys_typeMoveAndDelete_throughTheVectoredPath_A8() {
        val store = open(top = "")
        compose.onRoot().performKeyInput {
            pressKey(Key.C)
            pressKey(Key.A)
        }
        compose.waitForIdle()
        assertEquals(listOf("C", "A", null), row(store, 0))
        compose.onRoot().performKeyInput { pressKey(Key.Tab) }
        compose.waitForIdle()
        assertEquals(cursor(row = 2, column = 1, across = true), gridState())
        compose.onRoot().performKeyInput { pressKey(Key.DirectionUp) }
        compose.waitForIdle()
        assertEquals(cursor(row = 2, column = 1, across = false), gridState())
        compose.onRoot().performKeyInput { pressKey(Key.DirectionUp) }
        compose.waitForIdle()
        assertEquals(cursor(row = 1, column = 1, across = false, letter = "C"), gridState())
        compose.onRoot().performKeyInput { pressKey(Key.Backspace) }
        compose.waitForIdle()
        assertEquals(listOf(null, "A", null), row(store, 0))
    }

    @Test
    fun hardwareKeys_periodTogglesPencil_andShiftInvertsOneLetter_D33() {
        val store = open(top = "")
        compose.onRoot().performKeyInput {
            pressKey(Key.Period)
            pressKey(Key.A)
            withKeyDown(Key.ShiftLeft) { pressKey(Key.B) }
        }
        compose.waitForIdle()
        assertEquals(listOf("A", "B", null), row(store, 0))
        assertTrue(store.render.value.renderPencil(0))
        assertTrue(!store.render.value.renderPencil(1))
    }

    // --- Harness ---

    private fun open(top: String, prefs: BoardNavigation.NavigationPrefs = BoardNavigation.NavigationPrefs.DEFAULT): GameStore {
        val cells = List(9) { i -> if (i < top.length) Cell(top[i].toString(), SELF) else Cell(null, null) }
        val store = GameStore().also {
            it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, SeatRole.SOLVER), board(cells))))
        }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { RoomScreen(store = store, puzzle = PUZZLE, roomName = "Home Row", navigationPrefs = prefs) }
        }
        compose.waitForIdle()
        return store
    }

    private fun key(label: String) =
        compose.onNode(hasContentDescription(label) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))

    private fun press(label: String) {
        key(label).performClick()
        compose.waitForIdle()
    }

    private fun gridState(): String? =
        compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))
            .fetchSemanticsNode().config.getOrElseNullable(SemanticsProperties.StateDescription) { null }

    private fun cursor(row: Int, column: Int, across: Boolean, letter: String? = null) =
        gridCursorDescription(row = row, column = column, letter = letter, isAcross = across)

    private fun row(store: GameStore, row: Int): List<String?> = (0 until 3).map { store.render.value.renderValue(row * 3 + it) }

    private fun board(cells: List<Cell>) = Board(
        seq = 1,
        status = GameStatus.ONGOING,
        firstFillAt = null,
        completedAt = null,
        abandonedAt = null,
        cells = cells,
        checkedWrongCells = emptyList(),
        checkCount = 0,
        participants = listOf(Participant(SELF, "You", "#6F66D4", SeatRole.SOLVER, connected = true)),
        cursors = emptyList(),
        recentCommandIds = emptyList(),
        stats = null,
    )

    private companion object {
        const val SELF = "me"

        /** A 3 by 3 open square: three across words over three down words. */
        val PUZZLE = ClientPuzzle(
            rows = 3,
            cols = 3,
            blocks = emptyList(),
            circles = emptyList(),
            clues = Clues(
                across = listOf(
                    Clue(1, "Pet", listOf(0, 1, 2)),
                    Clue(4, "A much longer clue that runs on well past a single line of the slot", listOf(3, 4, 5)),
                    Clue(5, "Last", listOf(6, 7, 8)),
                ),
                down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Centre", listOf(1, 4, 7)), Clue(3, "Right", listOf(2, 5, 8))),
            ),
        )
    }
}
