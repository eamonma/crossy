// A dressed puzzle in the real room (PROTOCOL.md section 12, "A picture on the board"): the board does not wait for a
// picture, what passes the grid comes up as the board makes room for it, and Plain grid is this person's own.

package crossy.ui.pictures

import android.content.ComponentName
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.ViewGroup
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pinch
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.boards.ArtLayer
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.GameCompletedMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.ProtocolJson
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.store.SyncState
import crossy.ui.AmbientClock
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.RoomScreen
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.timePillSpeech
import kotlinx.coroutines.CompletableDeferred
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
import kotlinx.serialization.json.JsonElement

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class DressedRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private var isPlain by mutableStateOf(false)
    private var asked = 0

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

    private fun open(puzzle: ClientPuzzle, status: GameStatus = GameStatus.ONGOING, askEnding: (suspend () -> JsonElement?)? = null, read: ReadPicture = { null }) {
        val isOver = status == GameStatus.COMPLETED
        val cells = List(puzzle.rows * puzzle.cols) { if (isOver && it !in puzzle.blocks) Cell("A", "me") else Cell(null, null) }
        val board = Board(
            seq = 1, status = status, firstFillAt = null, completedAt = if (isOver) "2026-12-31T20:00:00.000Z" else null, abandonedAt = null, cells = cells,
            checkedWrongCells = emptyList(), checkCount = 0, participants = listOf(Participant("me", "You", "#000001", Role.SOLVER, connected = true)),
            cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
        )
        store = GameStore().also { it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", Role.SOLVER), board))) }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CrossyTheme(GridGround.STUDIO) {
                    RoomScreen(
                        store = store, puzzle = puzzle, roomName = "Room",
                        dressing = RoomDressing(readPicture = { hash -> asked++; read(hash) }, askEnding = askEnding, isPlain = isPlain, onPlain = { on -> isPlain = on }),
                    )
                }
            }
        }
        compose.waitForIdle()
    }

    private fun shot(): Shot {
        var shot: Shot? = null
        scenario!!.onActivity {
            val view = it.findViewById<ViewGroup>(android.R.id.content).getChildAt(0)
            shot = Shot(Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { pixels -> view.draw(Canvas(pixels)) }, density = 1f)
        }
        return shot!!
    }

    private fun board() = SemanticsMatcher("the board") { node ->
        node.config.getOrElseNullable(androidx.compose.ui.semantics.SemanticsProperties.ContentDescription) { null }?.any { it.startsWith(Copy.solve.grid.name(cols = 15, rows = 15)) } == true
    }

    private fun openFacts() {
        val pill = timePillSpeech(GameStatus.ONGOING, SyncState.LIVE, AmbientClock.display(null, null, 0), company = "").label
        compose.onNode(hasContentDescription(pill)).performClick()
        compose.waitForIdle()
    }

    private fun gridTop() = compose.onNode(board()).fetchSemanticsNode().positionInRoot.y.toInt()

    /** The colours of the leaves in the black squares, and those that only the flowers over the grid have. */
    private val leaves = (DressedSample.windowBox.layers[0] as ArtLayer.Drawn).colors.day
    private val flowers = (DressedSample.windowBox.layers[1] as ArtLayer.Drawn).colors.day - leaves.toSet()

    /** The flowers in bud stand over the grid. There is no room for them as the board opens, and a pinch makes it. */
    @Test
    fun whatPassesTheGridComesUpAsAPinchMakesRoomForIt_andNeverOverTheRoomsBar_PROTOCOL12() {
        open(DressedSample.windowBox.puzzle)
        compose.waitUntil(10_000) { compose.waitForIdle(); shot().count(leaves) > 50 }
        val top = gridTop()
        assertEquals("none is cut off at the top of the board", 0, shot().also { it.keep("room-window-box") }.count(flowers, top))
        compose.onNode(board()).performTouchInput { pinch(center - Offset(150f, 0f), center - Offset(50f, 0f), center + Offset(150f, 0f), center + Offset(50f, 0f)) }
        compose.waitForIdle()
        val out = shot().also { it.keep("room-window-box-out") }
        assertTrue("all of them are in the board's own window", out.count(flowers) > 400)
        assertEquals("and none past it", 0, out.count(flowers, top - 1))
    }

    @Test
    fun theBoardIsThereAtOnce_andThePictureComesToIt_thenPlainGridTakesItAway_PROTOCOL12() {
        val puzzle = PICTURED
        val picture = CompletableDeferred<ByteArray>()
        open(puzzle) { picture.await() }
        val top = gridTop()
        fun hasCome() = shot().at(205f, top + 205f).isNear(RED, by = 90) && !shot().at(205f, top + 205f).isNear(GridGround.STUDIO.board.cell, by = 20)
        assertEquals(false, hasCome())
        picture.complete(flat(RED))
        compose.waitUntil(10_000) { compose.waitForIdle(); hasCome() }
        isPlain = true
        compose.waitForIdle()
        assertEquals(false, hasCome())
        isPlain = false
        compose.waitUntil(10_000) { compose.waitForIdle(); hasCome() }
    }

    @Test
    fun theSwitchIsOnTheFactsSheetOfAPuzzleThatHasAPicture_andOfNoOther() {
        open(PICTURED)
        openFacts()
        compose.onNodeWithText(Copy.solve.plainGrid).assertIsOff().performClick()
        compose.onNodeWithText(Copy.solve.plainGrid).assertIsOn()
        assertTrue(isPlain)
        scenario!!.close()
        open(PICTURED.copy(art = null))
        openFacts()
        compose.waitForIdle()
        assertEquals(0, compose.onAllNodesWithText(Copy.solve.plainGrid).fetchSemanticsNodes().size)
    }

    @Test
    fun whatIsOnTheBoardIsSpokenAfterItsName_drawnOrNot_PROTOCOL12() {
        isPlain = true
        open(PICTURED)
        compose.onNode(hasContentDescription("A red field", substring = true)).assertExists()
    }

    @Test
    fun aFinishedRoomAsksForNone() {
        open(PICTURED, status = GameStatus.COMPLETED)
        compose.waitForIdle()
        assertEquals(0, asked)
    }

    /** What its maker had on it stays until the finish begins: while it waits, the board is the one that was solved. */
    @Test
    fun aSolvedBoardIsDressedUntilItsFinishBegins_PROTOCOL12() {
        val puzzle = DressedSample.windowBox.puzzle
        val ending = CompletableDeferred<JsonElement?>()
        open(puzzle, askEnding = { ending.await() })
        compose.waitUntil(10_000) { compose.waitForIdle(); shot().count(leaves) > 50 }
        compose.runOnIdle {
            store.receive(ServerMessage.CellSet(CellSetMessage(2, (0 until 225).first { it !in puzzle.blocks }, "A", "me", "c", "2026-12-31T20:00:00.000Z")))
            store.receive(ServerMessage.GameCompleted(GameCompletedMessage(3, "2026-12-31T20:00:00.000Z", Stats(60, 1, 1, 0))))
        }
        compose.waitForIdle()
        assertTrue("while it waits", shot().count(leaves) > 50)
        ending.complete(null)
        compose.waitUntil(10_000) { compose.waitForIdle(); shot().count(leaves) == 0 }
    }

    private companion object {
        val PICTURED: ClientPuzzle = DressedSample.quilt.puzzle.copy(
            art = ProtocolJson.parseToJsonElement("""[{"picture":"${"a".repeat(64)}","alt":"A red field","frame":{"x":0,"y":0,"w":15,"h":15}}]"""),
        )
    }
}
