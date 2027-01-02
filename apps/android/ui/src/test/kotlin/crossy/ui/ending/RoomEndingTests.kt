// A solved puzzle's ending in the real room (PROTOCOL.md section 12, "Showing an ending"): what the finish waits for, what
// is on the screen meanwhile, and how somebody sees it again. The finish is told by its sound, which begins with it.

package crossy.ui.ending

import android.content.ComponentName
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.ViewGroup
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.boards.ArtLayer
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.GameCompletedMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.RoomScreen
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.finishsound.LocalFinishPlayer
import crossy.ui.finishsound.ToldPlayer
import crossy.ui.pictures.DressedSample
import crossy.ui.pictures.RoomDressing
import crossy.ui.pictures.Shot
import crossy.ui.pictures.colors
import crossy.ui.pictures.count
import crossy.ui.pictures.keep
import java.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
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
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RoomEndingTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private var store = GameStore()
    private var asked = 0
    private val player = ToldPlayer()
    private val finishes get() = player.plays
    private var last = 8

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    private fun open(
        ending: JsonElement?, isPlain: Boolean = false, status: GameStatus = GameStatus.ONGOING, puzzle: ClientPuzzle = PUZZLE, letters: Map<Int, String> = NINE,
        ground: GridGround = GridGround.STUDIO, screens: Int = 0,
    ) {
        last = letters.keys.max()
        val isOver = status == GameStatus.COMPLETED
        val board = Board(
            seq = 1, status = status, firstFillAt = null, completedAt = if (isOver) "2026-12-31T20:00:00.000Z" else null, abandonedAt = null,
            cells = List(puzzle.rows * puzzle.cols) { i -> letters[i]?.takeIf { i != last || isOver }?.let { Cell(it, "ann") } ?: Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = listOf(Participant("ann", "Ann", "#000001", Role.SOLVER, connected = true)),
            cursors = emptyList(), recentCommandIds = emptyList(), stats = null, screens = screens,
        )
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("ann", Role.SOLVER), board)))
        val dressing = RoomDressing(readPicture = { null }, askEnding = { asked++; ending }, isPlain = isPlain)
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalFinishPlayer provides { player }) {
                    CrossyTheme(ground) { RoomScreen(store = store, puzzle = puzzle, roomName = "Room", dressing = dressing) }
                }
            }
        }
        compose.waitForIdle()
        // An ending is drawn at every frame, so a clock that runs by itself would run until it is over.
        compose.mainClock.autoAdvance = false
    }

    private fun finish() {
        val at = Instant.now().toString()
        store.receive(ServerMessage.CellSet(CellSetMessage(2, last, "T", "ann", "last", at)))
        store.receive(ServerMessage.GameCompleted(GameCompletedMessage(3, at, Stats(60, 9, 1, 0))))
    }

    private fun isThere(text: String) = compose.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty()
    private fun waitFor(text: String) = until { isThere(text) }

    /** A frame at a time, since some of an ending is made ready on another thread. */
    private fun until(isSo: () -> Boolean) = compose.waitUntil(10_000) {
        compose.mainClock.advanceTimeByFrame()
        isSo()
    }

    @Test
    fun theFinishWaitsForTheEnding_andGoesOnWhenItIsSkipped_PROTOCOL12() {
        open(LIT)
        assertEquals("nobody asks while it is solved (INV-6)", 0, asked)
        finish()
        waitFor(Copy.solve.ending.skip)
        assertEquals(0, finishes)
        compose.onNodeWithText(Copy.solve.ending.skip).assertIsDisplayed().performClick()
        until { finishes == 1 }
        until { !isThere(Copy.solve.ending.skip) }
        assertEquals(1, asked)
    }

    /** What is on the screen while it plays: the whole board stepped back with its flowers over it, all of it under the
     *  room's bar. */
    @Test
    fun theWholeEndingIsOnTheScreen_underTheRoomsBar_PROTOCOL12() {
        val sample = DressedSample.windowBox
        for (ground in listOf(GridGround.STUDIO, GridGround.OBSERVATORY)) {
            val name = "room-ending-window-box-$ground"
            open(sample.ending, puzzle = sample.puzzle, letters = sample.letters, ground = ground)
            val (leaves, all) = sample.layers.map { ground.colors((it as ArtLayer.Drawn).colors) }
            val flowers = all - leaves.toSet()
            val bar = compose.onNode(hasContentDescription(Copy.room.back)).fetchSemanticsNode().boundsInRoot.bottom.toInt()
            finish()
            waitFor(Copy.solve.ending.skip)
            until { shot().count(flowers) > 600 }
            val plays = shot().also { it.keep(name) }
            assertEquals("none of it lies over the bar", 0, plays.count(flowers + leaves, bottom = bar))
            assertTrue("the board is there", plays.count(leaves) > 400)
            assertTrue("with its letters", plays.count(listOf(ground.tokens.ink.rgb24)) > 400)
            scenario!!.close()
            store = GameStore()
        }
    }

    private fun shot(): Shot {
        var shot: Shot? = null
        scenario!!.onActivity {
            val view = it.findViewById<ViewGroup>(android.R.id.content).getChildAt(0)
            shot = Shot(Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { pixels -> view.draw(Canvas(pixels)) }, density = 1f)
        }
        return shot!!
    }

    @Test
    fun withNoEndingTheFinishIsAsItWas() {
        open(null)
        finish()
        until { finishes == 1 }
        assertEquals(false, isThere(Copy.solve.ending.skip))
    }

    @Test
    fun aRoomOpenedFinishedShowsNoneByItself_andItsCluesOfferToReplayIt_PROTOCOL12() {
        open(LIT, status = GameStatus.COMPLETED)
        until { asked == 1 }
        compose.mainClock.advanceTimeBy(3_000)
        assertEquals(false, isThere(Copy.solve.ending.skip))
        compose.onNodeWithText(Copy.solve.clueList.title).performClick()
        waitFor(Copy.solve.ending.replay)
        compose.onNodeWithText(Copy.solve.ending.replay).performClick()
        waitFor(Copy.solve.ending.skip)
        assertEquals("the finish is not seen twice", 0, finishes)
    }

    @Test
    fun withPlainGridOnThereIsNone_andNothingOffersOne_PROTOCOL12() {
        open(LIT, isPlain = true)
        finish()
        until { finishes == 1 }
        compose.mainClock.advanceTimeBy(5_000)
        compose.onNodeWithText(Copy.solve.clueList.title).performClick()
        waitFor("Middle")
        assertEquals(false, isThere(Copy.solve.ending.replay))
    }

    /** The player is told by the room itself: of the show as it plays, and then of no finish. */
    @Test
    fun aShowIsHeardInPlaceOfTheFinish_andAgainWhenSomebodyReplaysIt_PROTOCOL12() {
        open(SHOW)
        finish()
        until { "show" in player.told }
        until { player.told.last() == "rest" }
        // Whether its chord rings on goes by a clock that a test does not turn (FinishSoundTests has it).
        assertEquals(listOf("ready", "rest"), player.told.filter { it in setOf("ready", "play", "stop", "rest") })
        assertEquals("the finish has no piece of its own", 0, finishes)
        player.told.clear()
        until { isThere(Copy.solve.clueList.title) }
        compose.onNodeWithText(Copy.solve.clueList.title).performClick()
        waitFor(Copy.solve.ending.replay)
        compose.onNodeWithText(Copy.solve.ending.replay).performClick()
        waitFor(Copy.solve.ending.skip)
        until { "show" in player.told }
        compose.onNodeWithText(Copy.solve.ending.skip).performClick()
        until { player.told.last() == "rest" }
        assertEquals(listOf("make", "show", "hushed", "rest"), player.told.distinct())
    }

    /** The whole way from the answer to the screen. The square that the show colours is the first. */
    @Test
    fun aShowIsDrawnOnTheRoomsBoard_PROTOCOL12() {
        open(COLORED)
        finish()
        waitFor(Copy.solve.ending.skip)
        until { shot().pixels.let { pixels -> (0 until pixels.height step 2).any { pixels.getPixel(4, it) == 0xFF22AA44.toInt() } } }
    }

    @Test
    fun withATVInTheRoomAShowIsSeenAndNotHeard_PROTOCOL12() {
        open(SHOW, screens = 1)
        finish()
        waitFor(Copy.solve.ending.skip)
        until { !isThere(Copy.solve.ending.skip) }
        assertEquals(emptyList<String>(), player.told.filter { it == "make" || it == "show" || it == "play" })
    }

    private companion object {
        /** Nothing is drawn, and three letters light. */
        val LIT = Json.parseToJsonElement(
            """{"art":[],"strip":{"things":[],"boards":[{},{"ms":6000,"hold":4000,"lit":{"cells":[0,1,2],"line":"AAA"}}]}}""",
        )
        val NINE = (0 until 9).associateWith { "A" }

        /** It sounds at once and is home within two seconds. */
        val SHOW = Json.parseToJsonElement(
            """{"art":[],"show":{"props":[],"events":[{"at":0,"for":0.2,"who":["letter 0 0"],"hop":1,"sound":"pop"}],"home":1}}""",
        )
        val COLORED = Json.parseToJsonElement(
            """{"art":[],"show":{"props":[],"events":[{"at":0,"for":0,"who":["cell 0 0"],"color":"#22aa44"}],"home":9}}""",
        )
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = listOf(Clue(1, "Pet", listOf(0, 1, 2)), Clue(4, "Middle", listOf(3, 4, 5)), Clue(5, "Last", listOf(6, 7, 8))),
                down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Centre", listOf(1, 4, 7)), Clue(3, "Right", listOf(2, 5, 8))),
            ),
        )
    }
}
