// The whole room, and the one call that its finish makes (ENDGAME.md section 5.11). Robolectric drives Compose on
// the JVM.

package crossy.ui.finishsound

import android.content.ComponentName
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.finishsound.FinishGrid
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
import java.time.Instant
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
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
class RoomFinishSoundTests {
    @get:Rule val compose = createEmptyComposeRule()
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val store = GameStore()
    private val told = mutableListOf<String>()
    private val player = object : FinishPlaying {
        override fun ready() {
            told += "ready"
        }
        override fun play(puzzle: FinishGrid, loud: Float, withinMs: Long) {
            told += "play ${puzzle.cols}"
        }
        override fun stop() {
            told += "stop"
        }
    }

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(ComponentName(context, ComponentActivity::class.java))
        crossy.ui.copy.CopyRuntime.install(context)
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    private fun open(screens: Int = 0, status: GameStatus = GameStatus.ONGOING) {
        val isOver = status == GameStatus.COMPLETED
        val board = Board(
            seq = 1, status = status, firstFillAt = null, completedAt = if (isOver) "2026-12-31T20:00:00.000Z" else null, abandonedAt = null,
            cells = List(9) { if (it < 8 || isOver) Cell("A", "ann") else Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = listOf(Participant("ann", "Ann", "#000001", Role.SOLVER, connected = true)),
            cursors = emptyList(), recentCommandIds = emptyList(), stats = null, screens = screens,
        )
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("ann", Role.SOLVER), board)))
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalFinishPlayer provides { player }) {
                    CrossyTheme(GridGround.STUDIO) { RoomScreen(store = store, puzzle = PUZZLE, roomName = "Room") }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun finish(at: Instant = Instant.now()) {
        store.receive(ServerMessage.CellSet(CellSetMessage(2, 8, "A", "ann", "last", at.toString())))
        store.receive(ServerMessage.GameCompleted(GameCompletedMessage(3, at.toString(), Stats(60, 9, 1, 0))))
    }

    @Test
    fun theLastLetterPlaysThePieceOnce_andNothingOfThePuzzleIsSaidBefore_INV6() {
        open()
        assertEquals(listOf("ready"), told)
        finish()
        compose.mainClock.advanceTimeBy(500)
        assertEquals(listOf("ready", "play 3"), told)
    }

    @Test
    fun withATVInTheRoomItIsSilent() {
        open(screens = 1)
        finish()
        compose.mainClock.advanceTimeBy(500)
        assertEquals(listOf("ready", "stop"), told)
    }

    @Test
    fun aRoomOpenedFinishedIsSilent() {
        open(status = GameStatus.COMPLETED)
        assertEquals(emptyList<String>(), told)
    }

    /** The phone hears of the finish while the app is away, and the room draws it on the way back. */
    @Test
    fun aFinishWhileTheAppWasAwayIsSilentOnTheWayBack() {
        open()
        scenario!!.moveToState(Lifecycle.State.CREATED)
        finish(Instant.now().minusSeconds(5))
        scenario!!.moveToState(Lifecycle.State.RESUMED)
        compose.mainClock.advanceTimeBy(500)
        assertEquals(0, told.count { it.startsWith("play") })
    }

    private companion object {
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = listOf(Clue(1, "Pet", listOf(0, 1, 2)), Clue(4, "Middle", listOf(3, 4, 5)), Clue(5, "Last", listOf(6, 7, 8))),
                down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Centre", listOf(1, 4, 7)), Clue(3, "Right", listOf(2, 5, 8))),
            ),
        )
    }
}
