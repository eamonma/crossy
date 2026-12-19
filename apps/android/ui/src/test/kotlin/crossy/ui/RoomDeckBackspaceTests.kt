// The deck's Backspace in a live room, through the real RoomScreen and its key presses, against the
// board as it stands at the press (vectors/v1/navigation/backspace-step-back.json). InputActions is
// pinned to the vectors on its own (InputActionsTests); these tests pin the wiring around it. A deck
// key's gesture loop starts at its first press and lives on, so a handler it closed over then would
// keep reading the board as it was at that first press. Robolectric drives Compose on the JVM, so each
// press goes through the deck's own pointer input.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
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
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class RoomDeckBackspaceTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        EnglishCopy.install()
        // The test host activity, registered here rather than through a debug manifest dependency, so
        // no test activity ships in the app's debug build.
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
    fun backspaceOnASquareItJustClearedStepsBack_backspaceStepBack() {
        // The room opens with CAT across the top. Retype C and A (the cursor overwrites and steps to
        // T), and Backspace clears T in place. Two more presses each start on an empty square mid-word,
        // so each steps back one square and clears there. Read against the board of the first press,
        // T still counts as filled and the cursor holds on the cleared square.
        val store = open(top = "CAT")
        press("C")
        press("A")
        press(Copy.solve.keys.delete)
        assertEquals(listOf("C", "A", null), topRow(store))
        repeat(2) { press(Copy.solve.keys.delete) }
        assertEquals(listOf(null, null, null), topRow(store))
    }

    @Test
    fun backspaceDeletesAWordJustTyped_squareBySquare_backspaceStepBack() {
        // An empty board: type A and B, and the cursor waits on the empty third square. Each Backspace
        // steps back one square and clears it, so two presses empty the row.
        val store = open(top = "")
        press("A")
        press("B")
        assertEquals(listOf("A", "B", null), topRow(store))
        press(Copy.solve.keys.delete)
        assertEquals(listOf("A", null, null), topRow(store))
        press(Copy.solve.keys.delete)
        assertEquals(listOf(null, null, null), topRow(store))
    }

    // --- Harness ---

    private fun open(top: String): GameStore {
        val cells = List(9) { i -> if (i < top.length) Cell(top[i].toString(), SELF) else Cell(null, null) }
        val store = GameStore().also {
            it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, SeatRole.SOLVER), board(cells))))
        }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { RoomScreen(store = store, puzzle = PUZZLE, roomName = "Backspace") }
        }
        compose.waitForIdle()
        return store
    }

    /** One deck key, found by its spoken name (the letter, or solve.keys.delete). */
    private fun press(label: String) {
        compose.onNode(hasContentDescription(label) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
            .performClick()
        compose.waitForIdle()
    }

    private fun topRow(store: GameStore): List<String?> = (0 until 3).map { store.render.value.renderValue(it) }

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
