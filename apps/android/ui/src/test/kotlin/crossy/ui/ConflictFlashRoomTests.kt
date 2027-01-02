// A friend changes a letter, in a whole room on the store's own events (PROTOCOL.md section 8, D02): the square turns
// the friend's colour for a moment, which is the only sign that it changed. GridFlashTests hold how it fades; the twin
// of iOS ConflictFlashRoomTests.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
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
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ConflictFlashRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val store = GameStore()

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
    fun aFriendsLetterOverYoursFlashesTheSquare_andYourOwnDoesNot_PROTOCOL8_D02() {
        open()
        val paper = corner()
        write(by = SELF)
        step(64)
        assertEquals("only the letter is another", paper, corner())
        // A flash is over in 300 ms of the machine's own time, and a busy machine may not draw once in them, so the
        // friend goes on changing the letter until one is drawn.
        val flashed = (1..50).any {
            write(by = FRIEND)
            (1..4).any {
                step(FRAME)
                corner() != paper
            }
        }
        assertTrue("the square never flashed", flashed)
    }

    private fun open() {
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, Role.SOLVER), BOARD)))
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CrossyTheme(GridGround.STUDIO) { RoomScreen(store = store, puzzle = PUZZLE, roomName = "Tuesday") }
            }
        }
        compose.waitForIdle()
        compose.mainClock.autoAdvance = false
        step(1_500)
    }

    /** Another letter in the square than the one that is there. */
    private fun write(by: String) {
        compose.runOnIdle {
            val now = store.render.value
            val seq = now.seq + 1
            val letter = if (now.renderValue(SQUARE) == "I") "L" else "I"
            store.receive(ServerMessage.CellSet(CellSetMessage(seq, SQUARE, letter, by, "write-$seq", "2026-12-27T19:02:12Z")))
        }
    }

    private fun step(millis: Long) {
        compose.mainClock.advanceTimeBy(millis)
        compose.waitForIdle()
    }

    /** The colour of the square's lower left corner, which no letter or number reaches. */
    private fun corner(): Int {
        val board = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = SIDE, rows = SIDE)))
            .fetchSemanticsNode().boundsInRoot
        val side = board.width / SIDE
        val x = board.left + (SQUARE % SIDE + 0.1f) * side
        val y = board.top + (SQUARE / SIDE + 0.9f) * side
        return screen().getPixel(x.toInt(), y.toInt())
    }

    private fun screen(): Bitmap {
        var pixels: Bitmap? = null
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            pixels = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
        }
        return pixels!!
    }

    private companion object {
        const val SELF = "me"
        const val FRIEND = "jun"
        const val FRAME = 16L

        /** Enough squares to fill the width, so that the board's frame is the squares'. */
        const val SIDE = 9

        /** In the middle, away from the cursor's word. */
        const val SQUARE = 4 * SIDE + 4

        val BOARD = Board(
            seq = 0,
            status = GameStatus.ONGOING,
            firstFillAt = null,
            completedAt = null,
            abandonedAt = null,
            cells = List(SIDE * SIDE) { if (it == SQUARE) Cell("I", SELF) else Cell(null, null) },
            checkedWrongCells = emptyList(),
            checkCount = 0,
            participants = listOf(
                Participant(SELF, "You", "#6F66D4", Role.SOLVER, connected = true),
                Participant(FRIEND, "Jun", "#DE5722", Role.SOLVER, connected = true),
            ),
            cursors = emptyList(),
            recentCommandIds = emptyList(),
            stats = null,
        )

        /** An open square, nine across words over nine down. */
        val PUZZLE = ClientPuzzle(
            rows = SIDE,
            cols = SIDE,
            blocks = emptyList(),
            circles = emptyList(),
            clues = Clues(
                across = (0 until SIDE).map { r -> Clue(if (r == 0) 1 else SIDE + r, "Across", List(SIDE) { r * SIDE + it }) },
                down = (0 until SIDE).map { c -> Clue(c + 1, "Down", List(SIDE) { it * SIDE + c }) },
            ),
        )
    }
}
