// A board larger than its place is seen through a window (BoardWindow), in the real room and by itself: pinched open,
// or panned in its band because it would not be read any smaller, it changes nothing outside its own frame. The room
// is drawn under Robolectric's native graphics and read back as pixels.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pinch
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
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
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
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class BoardWindowTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    // MARK: The window

    @Test
    fun aBoardThatIsAllThereIsNotCut_soWhatLiesOnItsEdgeStaysWhole() {
        assertNull(BoardWindow.of(null, 411f, 411f, 15, 15))
        assertNull(BoardWindow.of(GridCamera.initial(411f, 411f, 15, 15), 411f, 411f, 15, 15))
        // A small board that stands in the middle of its frame.
        assertNull(BoardWindow.of(null, 411f, 411f, 3, 3))
    }

    @Test
    fun aBoardLargerThanItsFrameIsCutThere() {
        val zoomed = GridCamera.initial(411f, 411f, 15, 15).zoomed(2f, 200f, 200f, 411f, 411f, 15, 15)
        assertEquals(Rect(0f, 0f, 411f, 411f), BoardWindow.of(zoomed, 411f, 411f, 15, 15))
        // One that is panned from the start, at the smallest it can be read.
        assertEquals(Rect(0f, 0f, 360f, 220f), BoardWindow.of(null, 360f, 220f, 21, 21))
    }

    @Test
    fun theWindowOpensAsTheBoardStepsBack_untilAllOfItIsInSight() {
        val zoomed = GridCamera.initial(411f, 411f, 15, 15).zoomed(2f, 200f, 200f, 411f, 411f, 15, 15)
        val windows = listOf(0f, 0.25f, 0.5f, 1f).map { BoardWindow.of(zoomed, 411f, 411f, 15, 15, away = it)!! }
        for ((near, far) in windows.zipWithNext()) assertTrue(far.left < near.left && far.top < near.top && far.right > near.right && far.bottom > near.bottom)
        val side = 15 * GridModule.UNIT * zoomed.scale
        val whole = windows.last()
        assertTrue(whole.left <= zoomed.offsetX && whole.top <= zoomed.offsetY && whole.right >= zoomed.offsetX + side && whole.bottom >= zoomed.offsetY + side)
    }

    // MARK: The room

    @Test
    fun pinchedOpen_theRoomsBoardChangesNothingOutsideItsFrame() {
        open()
        val frame = boardFrame()
        val before = pixels()
        compose.onNode(board()).performTouchInput {
            pinch(start0 = center - Offset(40f, 0f), end0 = center - Offset(140f, 0f), start1 = center + Offset(40f, 0f), end1 = center + Offset(140f, 0f))
        }
        compose.waitForIdle()
        val after = pixels()
        assertNotEquals("the board was not pinched", emptyList<String>(), changes(before, after, inside = frame))
        assertEquals(emptyList<String>(), changes(before, after, outside = frame))
    }

    /** On a small phone a board that would be too small to read is panned in its band, and covers neither the room's
     *  name nor the clue. */
    @Test
    @Config(sdk = [35], qualifiers = "w360dp-h600dp-mdpi")
    fun onASmallPhone_theRoomsBoardStaysUnderTheBarAndOverTheClue() {
        open()
        val frame = boardFrame()
        val clue = compose.onNode(androidx.compose.ui.test.hasStateDescription(Copy.solve.clueList.show)).fetchSemanticsNode().boundsInRoot
        val back = compose.onNode(hasContentDescription(Copy.room.back)).fetchSemanticsNode().boundsInRoot
        assertTrue("$frame over $clue", frame.bottom <= clue.top)
        assertTrue("$frame under $back", frame.top >= back.bottom)
        val shot = pixels()
        val black = GridGround.STUDIO.board.block.toColor()
        for (y in 0 until frame.top.toInt()) for (x in 0 until shot.width step 2) {
            // The room's words are ink, a hair off a black square: a run of them is a square.
            assertTrue("a square at $x, $y", (0 until 8).any { d -> x + d >= shot.width || shot.getPixel(x + d, y) != black.toArgb() })
        }
    }

    // --- Harness ---

    private fun board() = hasContentDescription(Copy.solve.grid.name(cols = SIDE, rows = SIDE))

    private fun boardFrame(): Rect = compose.onNode(board()).fetchSemanticsNode().let { Rect(it.positionInRoot, androidx.compose.ui.geometry.Size(it.size.width.toFloat(), it.size.height.toFloat())) }

    private fun open() {
        val cells = List(SIDE * SIDE) { Cell(null, null) }
        val store = GameStore().also {
            it.receive(
                ServerMessage.Welcome(
                    WelcomeMessage(
                        1, WelcomeMessage.SelfIdentity("me", Role.SOLVER),
                        Board(
                            seq = 1, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = cells,
                            checkedWrongCells = emptyList(), checkCount = 0,
                            participants = listOf(Participant("me", "You", "#000001", Role.SOLVER, connected = true)),
                            cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
                        ),
                    ),
                ),
            )
        }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { CrossyTheme(GridGround.STUDIO) { RoomScreen(store = store, puzzle = PUZZLE, roomName = "Room") } }
        }
        compose.waitForIdle()
    }

    private fun pixels(): Bitmap {
        lateinit var out: Bitmap
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            out = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
        }
        return out
    }

    private fun changes(before: Bitmap, after: Bitmap, inside: Rect? = null, outside: Rect? = null): List<String> = buildList {
        for (y in 0 until before.height) for (x in 0 until before.width) {
            val point = Offset(x + 0.5f, y + 0.5f)
            // A board that is all there has half its closing line outside its frame.
            if (inside != null && point !in inside || outside != null && point in outside.inflate(1f)) continue
            if (before.getPixel(x, y) != after.getPixel(x, y) && size < 5) add("$x, $y")
        }
    }

    private companion object {
        const val SIDE = 15
        private val black = setOf(4, 10, 19, 25, 34, 40, 60, 61, 62, 100, 112, 124, 162, 163, 164, 184, 190, 199, 205, 214, 220)
        val PUZZLE = ClientPuzzle(
            rows = SIDE, cols = SIDE, blocks = black.toList(), circles = emptyList(),
            clues = Clues(across = listOf(Clue(1, "First", listOf(0, 1, 2, 3))), down = listOf(Clue(1, "Down", listOf(0, 15, 30, 45)))),
        )
    }
}
