// The finished page as the room has it (FinishedPage.kt; design/post-game/ENDGAME.md): what a press on it does outside it,
// and what of the room is on it. How the page itself goes is FinishedRoomTests', what is offered on it CrewRoomTests', and
// how a room comes to it LiveFinishTests' and OpensFinishedTests'.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.remember
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.EndgameKeystroke
import crossy.protocol.GameStatus
import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.protocol.PicksResponse
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.RouteResult
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.store.endgame.OpeningSlot
import crossy.store.endgame.RoomOpening
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.hands.downStroke
import java.time.Duration
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
class FinishedPageTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private var ticks = 0
    private val chosen = mutableListOf<Double>()

    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) = Unit

        override fun keyTick() {
            ticks++
        }
    }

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

    @Test
    fun aStepIsFeltAsAKeyIs() {
        open()
        press(Copy.endgame.step.previous)
        assertTrue("$ticks", ticks > 0)
    }

    @Test
    fun theSpeedSomebodyChoosesIsRemembered() {
        open()
        compose.onNode(hasContentDescription(Copy.endgame.play.speed, substring = true) and SemanticsMatcher.keyIsDefined(SemanticsActions.OnClick)).performSemanticsAction(SemanticsActions.OnClick)
        step(100)
        assertEquals(listOf(1.5), chosen)
    }

    @Test
    fun whoeverAskedForTheReplayGetsIt_andNobodyElseDoes() {
        open()
        assertFalse(isPlaying())
        open(opening = RoomOpening.REPLAY)
        assertTrue(isPlaying())
    }

    /** With a TV the phone is its remote, and the room hears each press (PROTOCOL.md section 9a). */
    @Test
    fun playWithATVInTheRoomIsTheRooms() {
        open(screens = 1)
        assertEquals(0, moves())
        press(Copy.endgame.play.start)
        assertEquals(1, moves())
    }

    /** What was written by hand is there to be read (D54). */
    @Test
    fun theFinishedBoardKeepsWhatWasWrittenByHand() {
        open()
        val printed = board()
        open(written = true)
        assertFalse(printed.contentEquals(board()))
    }

    private fun moves() = store.outbox.filterIsInstance<ClientMessage.MovePlayback>().size

    private fun isPlaying() = compose.onAllNodes(hasContentDescription(Copy.endgame.play.pause)).fetchSemanticsNodes().isNotEmpty()

    private fun press(label: String) {
        compose.onNode(hasContentDescription(label)).performTouchInput { down(center); up() }
        step(100)
    }

    private fun board(): IntArray {
        lateinit var out: IntArray
        val at = compose.onNode(hasContentDescription("squares in place", substring = true)).fetchSemanticsNode().boundsInRoot
        scenario!!.onActivity {
            val view = it.findViewById<View>(android.R.id.content)
            val all = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { to -> view.draw(Canvas(to)) }
            out = IntArray(at.width.toInt() * at.height.toInt()).also { to -> all.getPixels(to, 0, at.width.toInt(), at.left.toInt(), at.top.toInt(), at.width.toInt(), at.height.toInt()) }
        }
        return out
    }

    private fun open(screens: Int = 0, opening: RoomOpening = RoomOpening.ROOM, written: Boolean = false) {
        scenario?.close()
        store = GameStore().also {
            it.receive(
                ServerMessage.Welcome(
                    WelcomeMessage(
                        1, WelcomeMessage.SelfIdentity("ann", Role.SOLVER),
                        Board(
                            seq = 1, status = GameStatus.COMPLETED, firstFillAt = null, completedAt = "2026-12-22T19:58:00.000Z", abandonedAt = null,
                            cells = List(9) { cell -> Cell("A", "ann", h = if (written && cell == 4) downStroke() else null) }, checkedWrongCells = emptyList(), checkCount = 0,
                            participants = listOf("ann", "bo").mapIndexed { i, id -> Participant(id, id, RoomColour.wire(i), Role.SOLVER, connected = true) },
                            cursors = emptyList(), recentCommandIds = emptyList(), stats = null, screens = screens,
                        ),
                    ),
                ),
            )
        }
        val memory = object : EndgameSpeedMemory {
            override fun read(): Double? = null

            override fun write(speed: Double) {
                chosen += speed
            }
        }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CrossyTheme(GridGround.STUDIO) {
                    RoomScreen(
                        store, PUZZLE, "Room", haptics = hand, me = "ann",
                        endgame = remember { EndgameHost(keystrokes = { RouteResult.Ok(LOG) }, picks = { RouteResult.Ok(PicksResponse(emptyList(), null)) }, OpeningSlot(opening), memory) },
                    )
                }
            }
        }
        compose.mainClock.autoAdvance = false
        step(1_500)
    }

    /** In frames, on the test's clock and the phone's own at once. */
    private fun step(millis: Long) {
        var left = millis
        while (left > 0) {
            val by = minOf(left, 48)
            compose.mainClock.advanceTimeBy(by)
            shadowOf(android.os.Looper.getMainLooper()).idleFor(Duration.ofMillis(by))
            left -= by
        }
        compose.waitForIdle()
    }

    private companion object {
        val LOG = KeystrokesResponse(9.0, List(9) { EndgameKeystroke(it, if (it < 4) "ann" else "bo", "A", it.toDouble(), correct = true, first = true) }, emptyList())
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = List(3) { Clue(listOf(1, 4, 5)[it], "Across", listOf(it * 3, it * 3 + 1, it * 3 + 2)) },
                down = List(3) { Clue(it + 1, "Down", listOf(it, it + 3, it + 6)) },
            ),
        )
    }
}
