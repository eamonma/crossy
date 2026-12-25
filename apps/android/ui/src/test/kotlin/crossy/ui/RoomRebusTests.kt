// Rebus through the real RoomScreen (design/solve/REBUS.md): the key that leads the bottom row and turns
// Done while an entry is open (R1, R12), a held square opening an entry and a moving finger not (R2),
// the lens beside the square with the clue kept in its slot (R8), the cap's refusal said in the lens
// (R9), a tap on the composing square keeping the value and a tap elsewhere writing then moving (R13,
// R18), the room ending under an entry (R17), the first-time line until the first write (R25) and the
// actions TalkBack offers (R27). Every press goes through the keys' and the board's own pointer input
// under Robolectric; the pure rules are SolveKeysTests', RebusEntryTests' and RebusFaceTests'.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.GameAbandonedMessage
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
import org.junit.Assert.assertNull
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
class RoomRebusTests {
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

    // MARK: Starting

    @Test
    fun theRebusKey_leadsTheBottomRow_asWideAsDelete_R1() {
        open()
        val rebus = key(Copy.solve.rebus.start).getBoundsInRoot()
        val delete = key(Copy.solve.keys.delete).getBoundsInRoot()
        val z = key("Z").getBoundsInRoot()
        assertEquals(delete.top, rebus.top)
        assertEquals(delete.right - delete.left, rebus.right - rebus.left)
        assertTrue(rebus.right <= z.left)
    }

    @Test
    fun theKey_isDone_whileAnEntryIsOpen_andDoneWritesAndStepsOn_R1_R12() {
        val store = open()
        press(Copy.solve.rebus.start)
        key(Copy.solve.rebus.commit).assertExists()
        press("B")
        press("O")
        assertNull("nothing reaches the board while composing", store.render.value.renderValue(0))
        press(Copy.solve.rebus.commit)
        assertEquals("BO", store.render.value.renderValue(0))
        assertEquals(cursor(row = 1, column = 2, across = true), gridState())
        key(Copy.solve.rebus.start).assertExists()
    }

    @Test
    fun holdingASquare_opensAnEntryThere_andTheLiftDoesNothingMore_R2() {
        open()
        hold(cell = 4)
        key(Copy.solve.rebus.commit).assertExists()
        assertEquals(cursor(row = 2, column = 2, across = true), gridState())
    }

    @Test
    fun aFingerThatMoves_isNotAHold_R2() {
        open()
        val at = cellCentre(4)
        board().performTouchInput {
            down(at)
            moveTo(at + Offset(80f, 0f))
            advanceEventTime(700)
            up()
        }
        compose.waitForIdle()
        key(Copy.solve.rebus.start).assertExists()
    }

    @Test
    fun escapeOpensAnEntry_fromAHardwareKeyboard_R3() {
        open()
        compose.onRoot().performKeyInput { pressKey(Key.Escape) }
        compose.waitForIdle()
        key(Copy.solve.rebus.commit).assertExists()
    }

    @Test
    fun escapeCancelsAnOpenEntry_writingNothing_R12() {
        val store = open()
        press(Copy.solve.rebus.start)
        press("B")
        press("O")
        val before = gridState()
        compose.onRoot().performKeyInput { pressKey(Key.Escape) }
        compose.waitForIdle()
        key(Copy.solve.rebus.start).assertExists()
        assertNull("Escape sends nothing", store.render.value.renderValue(0))
        assertEquals(before, gridState())
    }

    // MARK: Composing

    @Test
    fun theClueStaysInItsSlot_whileComposing_R8() {
        open()
        val slot = compose.onNode(hasContentDescription(clueBarSpeech(ActiveClue(1, true, "Pet"))))
        val before = slot.getBoundsInRoot()
        press(Copy.solve.rebus.start)
        assertEquals(before, slot.getBoundsInRoot())
    }

    @Test
    fun theLens_isAnElementWithDoneAsItsAction_R27() {
        val store = open()
        press(Copy.solve.rebus.start)
        press("H")
        lens().assertExists()
        lens().performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        assertEquals("H", store.render.value.renderValue(0))
    }

    @Test
    fun theCap_refusesTheEleventhLetter_andSaysSo_R9() {
        val store = open()
        press(Copy.solve.rebus.start)
        for (c in "ABCDEFGHIJK") press(c.toString())
        compose.onNode(hasText(Copy.solve.rebus.full(count = 10)), useUnmergedTree = true).assertExists()
        press(Copy.solve.rebus.commit)
        assertEquals("ABCDEFGHIJ", store.render.value.renderValue(0))
    }

    // MARK: Finishing and editing

    @Test
    fun aTapOnTheComposingSquare_keepsTheValueToAddTo_R18() {
        val store = open(cells = mapOf(0 to "HE"))
        press(Copy.solve.rebus.start)
        tap(cell = 0)
        key(Copy.solve.rebus.commit).assertExists()
        assertEquals(cursor(row = 1, column = 1, across = true, letter = "HE"), gridState())
        press("A")
        press(Copy.solve.rebus.commit)
        assertEquals("HEA", store.render.value.renderValue(0))
    }

    @Test
    fun aTapOnAnotherSquare_writesTheEntry_thenMoves_R13() {
        val store = open()
        press(Copy.solve.rebus.start)
        press("H")
        press("E")
        tap(cell = 8)
        assertEquals("HE", store.render.value.renderValue(0))
        assertEquals(cursor(row = 3, column = 3, across = true), gridState())
        key(Copy.solve.rebus.start).assertExists()
    }

    @Test
    fun aRoomThatEnds_closesTheEntryWithoutWriting_R17() {
        val store = open()
        press(Copy.solve.rebus.start)
        press("H")
        press("E")
        compose.runOnIdle { store.receive(ServerMessage.GameAbandoned(GameAbandonedMessage(2, "2026-12-20T10:00:00Z", SELF))) }
        compose.waitForIdle()
        assertNull(store.render.value.renderValue(0))
        lens().assertDoesNotExist()
    }

    // MARK: Teaching

    @Test
    fun theFirstTimeLine_showsUntilTheFirstWrite_R25() {
        val memory = RebusHintMemory.InMemory()
        open(hint = memory)
        press(Copy.solve.rebus.start)
        hint().assertExists()
        press(Copy.solve.rebus.commit) // nothing typed: nothing written, the line stays due
        press(Copy.solve.rebus.start)
        hint().assertExists()
        press("O")
        press("N")
        press(Copy.solve.rebus.commit)
        assertTrue(memory.written)
        press(Copy.solve.rebus.start)
        hint().assertDoesNotExist()
    }

    // MARK: Actions (R27)

    @Test
    fun rebus_isAnActionOnTheBoardAndTheClueSlot_R27() {
        open()
        val board = board()
        val actions = board.fetchSemanticsNode().config[SemanticsActions.CustomActions]
        val rebus = actions.single { it.label == Copy.solve.rebus.start }
        compose.runOnIdle { rebus.action() }
        compose.waitForIdle()
        key(Copy.solve.rebus.commit).assertExists()
        val slot = compose.onNode(hasContentDescription(clueBarSpeech(ActiveClue(1, true, "Pet"))))
        assertTrue(slot.fetchSemanticsNode().config[SemanticsActions.CustomActions].any { it.label == Copy.solve.rebus.commit })
    }

    // --- Harness ---

    // MARK: From a waiting room

    @Test
    fun theCursorStartsOnTheSquareChosenInTheWaitingRoom() {
        open(landing = RoomLanding(GridSelection(5, isAcross = false)))
        assertEquals(cursor(row = 2, column = 3, across = false), gridState())
    }

    @Test
    fun noSquareChosen_orOneThePuzzleDoesNotHave_startsAtTheFirst() {
        open(landing = RoomLanding(null))
        assertEquals(cursor(row = 1, column = 1, across = true), gridState())
        scenario?.close()
        open(landing = RoomLanding(GridSelection(99, isAcross = false)))
        assertEquals(cursor(row = 1, column = 1, across = true), gridState())
    }

    private fun open(
        cells: Map<Int, String> = emptyMap(),
        hint: RebusHintMemory = RebusHintMemory.InMemory(),
        landing: RoomLanding? = null,
    ): GameStore {
        val board = List(9) { i -> cells[i]?.let { Cell(it, SELF) } ?: Cell(null, null) }
        val store = GameStore().also {
            it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, SeatRole.SOLVER), board(board))))
        }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { RoomScreen(store = store, puzzle = PUZZLE, roomName = "Rebus", rebusHint = hint, landing = landing) }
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

    private fun board() = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))

    private fun lens() = compose.onNode(
        hasContentDescription(Copy.solve.rebus.start) and SemanticsMatcher.keyIsDefined(SemanticsProperties.StateDescription),
    )

    private fun hint() = compose.onNode(hasText(Copy.solve.rebus.hint), useUnmergedTree = true)

    /** A square's centre in the board's px, through the board's resting camera (a small board's squares
     *  are capped and the board centred, so the squares are not a third of the canvas each). */
    private fun cellCentre(cell: Int): Offset {
        val size = board().fetchSemanticsNode().size
        val d = ApplicationProvider.getApplicationContext<android.app.Application>().resources.displayMetrics.density
        val cam = GridCamera.initial(size.width / d, size.height / d, 3, 3)
        val side = GridModule.UNIT * cam.scale
        return Offset((cam.offsetX + (cell % 3 + 0.5f) * side) * d, (cam.offsetY + (cell / 3 + 0.5f) * side) * d)
    }

    private fun tap(cell: Int) {
        val at = cellCentre(cell)
        board().performTouchInput { click(at) }
        compose.waitForIdle()
    }

    private fun hold(cell: Int) {
        val at = cellCentre(cell)
        board().performTouchInput {
            down(at)
            advanceEventTime(700)
            up()
        }
        compose.waitForIdle()
    }

    private fun gridState(): String? =
        board().fetchSemanticsNode().config.getOrElseNullable(SemanticsProperties.StateDescription) { null }

    private fun cursor(row: Int, column: Int, across: Boolean, letter: String? = null) =
        gridCursorDescription(row = row, column = column, letter = letter, isAcross = across)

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
                across = listOf(Clue(1, "Pet", listOf(0, 1, 2)), Clue(4, "Middle", listOf(3, 4, 5)), Clue(5, "Last", listOf(6, 7, 8))),
                down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Centre", listOf(1, 4, 7)), Clue(3, "Right", listOf(2, 5, 8))),
            ),
        )
    }
}
