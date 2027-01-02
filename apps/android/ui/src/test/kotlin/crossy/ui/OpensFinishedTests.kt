// A finished game opens finished, whatever led into it, on a slow line: never a key or a clue under the board, and
// every letter in the colour of whoever placed it from the frame it is first seen on. The room's own screen over a
// store that has been told what the first answer says, with the answers let through one at a time. Twin of iOS
// OpensFinishedTests.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.RGBColor
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.EndgameKeystroke
import crossy.protocol.GameCompletedMessage
import crossy.protocol.GameEnding
import crossy.protocol.GameStatus
import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.protocol.PicksResponse
import crossy.protocol.RouteResult
import crossy.protocol.ServerMessage
import crossy.protocol.Stats
import crossy.protocol.WelcomeMessage
import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import crossy.protocol.WireTitles
import crossy.protocol.WireValue
import crossy.store.GameStore
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.CompletableDeferred
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import crossy.protocol.Role as SeatRole

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class OpensFinishedTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private lateinit var play: CompletableDeferred<RouteResult<KeystrokesResponse>>
    private lateinit var analysis: CompletableDeferred<RoomAnalysis?>
    private var asked = 0
    private val felt = ArrayList<SolveHaptic>()
    private var titles: WireTitles? = null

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

    // MARK: The finished board

    @Test
    fun `INV-3 a finished game has no keys at any moment, and its board is drawn before the welcome`() {
        open(GameEnding.Completed(AT), named())
        isFinished("at first")
        assertEquals("nothing on the board yet", listOf(plain()), squares().distinct())
        assertEquals("asked beside the socket", 1, asked)
        play.complete(RouteResult.Ok(LOG))
        step()
        isFinished("with the play log")
        val drawn = squares()
        assertNotEquals("whose squares are whose", drawn.first(), drawn.last())
        store.receiveOnMain(welcome(GameStatus.COMPLETED))
        isFinished("with the welcome")
        assertEquals("nothing on the board changes with the welcome", drawn, squares())
        assertEquals("a finish nobody saw is not played", emptyList<SolveHaptic>(), felt.filter { it == SolveHaptic.COMPLETION })
        assertEquals(1, asked)
    }

    /** A square somebody has a title for stays a tile, whose letter is the room's, and before the welcome the log's. */
    @Test
    fun `a title's square has its letter before the welcome too`() {
        val line = WireSentence("sprinter.line", mapOf("count" to WireValue.Count(2), "amount" to WireValue.Numeral(2), "span" to WireValue.Duration(3.0)))
        titles = WireTitles(listOf(WireTitle("sprinter", listOf("ann"), 3.0, listOf(0, 1), WireSentence("sprinter.name", emptyMap()), line)))
        open(GameEnding.Completed(AT), named())
        play.complete(RouteResult.Ok(LOG))
        repeat(4) { step() }
        val drawn = pixels()
        store.receiveOnMain(welcome(GameStatus.COMPLETED))
        repeat(4) { step() }
        assertTrue("the board is the same to the pixel", drawn.contentEquals(pixels()))
    }

    @Test
    fun `an older server that does not say who is who is waited for, with no letter in a guessed colour`() {
        open(GameEnding.Completed(AT), named().map { it.copy(displayName = "", color = "") })
        play.complete(RouteResult.Ok(LOG))
        step()
        isFinished("with the play log")
        assertEquals(listOf(plain()), squares().distinct())
        store.receiveOnMain(welcome(GameStatus.COMPLETED))
        assertNotEquals(squares().first(), squares().last())
    }

    @Test
    fun `somebody who came after the finish opens to the finished board in its colours`() {
        open(GameEnding.Completed(AT), named())
        play.complete(RouteResult.Forbidden)
        store.receiveOnMain(welcome(GameStatus.COMPLETED))
        isFinished("without the play log")
        assertEquals("letters are held until their colours are known", listOf(plain()), squares().distinct())
        analysis.complete(RoomAnalysis(LOG.events.associate { it.cell to it.userId }))
        step()
        assertNotEquals(squares().first(), squares().last())
    }

    @Test
    fun `INV-3 the welcome wins, and the finish that is still to come is played whole`() {
        open(GameEnding.Completed(AT), named())
        play.complete(RouteResult.Ok(LOG))
        step()
        store.receiveOnMain(welcome(GameStatus.ONGOING))
        key("Q").assertExists()
        play = CompletableDeferred(RouteResult.Ok(LOG))
        store.receiveOnMain(ServerMessage.GameCompleted(GameCompletedMessage(2, AT, Stats(60, 9, 2, 0))))
        step()
        assertEquals(1, felt.count { it == SolveHaptic.COMPLETION })
        assertEquals("asked again at the finish that was", 2, asked)
    }

    // MARK: Not over, or nobody knows

    @Test
    fun `a game being solved has its keys and its clue at once`() {
        open(GameEnding.Ongoing, named())
        key("Q").assertExists()
        clue().assertExists()
        assertEquals(0, asked)
    }

    @Test
    fun `a room nobody has spoken for is its board alone until the welcome`() {
        open(GameEnding.Unsaid, named())
        board().assertExists()
        key("Q").assertDoesNotExist()
        clue().assertDoesNotExist()
        store.receiveOnMain(welcome(GameStatus.ONGOING))
        key("Q").assertExists()
        clue().assertExists()
        scenario?.close()
        open(GameEnding.Unsaid, named())
        store.receiveOnMain(welcome(GameStatus.COMPLETED))
        isFinished("unsaid, and over")
    }

    @Test
    fun `a room its host ended has no keys either`() {
        open(GameEnding.Abandoned(AT), named())
        key("Q").assertDoesNotExist()
        compose.onNode(hasText(Copy.room.ended)).assertExists()
    }

    // MARK: Harness

    private fun named() = listOf(
        Participant("ann", "Ann", "#000000", SeatRole.HOST, connected = false),
        Participant("bo", "Bo", "#000005", SeatRole.SOLVER, connected = false),
    )

    private fun open(ending: GameEnding, roster: List<Participant>) {
        play = CompletableDeferred()
        analysis = CompletableDeferred()
        asked = 0
        felt.clear()
        store = GameStore().apply {
            seedRoster(roster)
            seed(ending)
        }
        val haptics = object : SolveHapticPlayer {
            override fun play(haptic: SolveHaptic) {
                felt += haptic
            }
            override fun keyTick() = Unit
        }
        val endgame = EndgameHost(
            keystrokes = {
                asked += 1
                play.await()
            },
            picks = { RouteResult.Ok(PicksResponse(emptyList(), titles)) },
        )
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalDensity provides Density(1f, 1f)) {
                    CrossyTheme(GridGround.STUDIO) {
                        RoomScreen(
                            store, PUZZLE, "Room", haptics = haptics, endgame = endgame, fetchAnalysis = { analysis.await() }, me = "ann",
                            endingUnsaid = ending == GameEnding.Unsaid,
                        )
                    }
                }
            }
        }
        step()
    }

    private fun step() {
        compose.mainClock.advanceTimeBy(600)
        compose.waitForIdle()
    }

    private fun GameStore.receiveOnMain(message: ServerMessage) {
        compose.runOnIdle { receive(message) }
        step()
    }

    private fun welcome(status: GameStatus): ServerMessage {
        val done = status == GameStatus.COMPLETED
        return ServerMessage.Welcome(
            WelcomeMessage(
                1, WelcomeMessage.SelfIdentity("ann", SeatRole.HOST),
                Board(
                    seq = 1, status = status, firstFillAt = "2026-12-20T20:00:00.000Z", completedAt = AT.takeIf { done }, abandonedAt = null,
                    // A room that is still being solved has a square to fill.
                    cells = List(9) { if (done || it > 0) Cell("A", if (it < 4) "ann" else "bo") else Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
                    participants = named().map { it.copy(connected = true) }, cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
                ),
            ),
        )
    }

    private fun key(letter: String) =
        compose.onNode(hasContentDescription(letter) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))

    private fun clue() = compose.onNode(hasStateDescription(Copy.solve.clueList.show))

    private fun board() = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))

    private fun isFinished(when_: String) {
        key("Q").assertDoesNotExist()
        clue().assertDoesNotExist()
        assertTrue(when_, compose.onAllNodes(hasText(Copy.solve.clueList.title)).fetchSemanticsNodes().isNotEmpty())
    }

    private fun plain() = argb(GridGround.STUDIO.board.cell)

    private fun argb(c: RGBColor) = android.graphics.Color.rgb(c.red, c.green, c.blue)

    /** The paper of each square, beside its letter, or [LETTER] for plain paper with a letter on it. */
    private fun squares(): List<Int> {
        val out = ArrayList<Int>()
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            val pixels = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
            val at = boardAt(pixels)
            val side = at.width() / 3f
            for (row in 0 until 3) for (col in 0 until 3) {
                fun ink(x: Float, y: Float) = pixels.getPixel((at.left + side * (col + x)).toInt(), (at.top + side * (row + y)).toInt())
                val paper = ink(0.12f, 0.88f)
                val hasLetter = (0..20).any { x -> (0..20).any { y -> ink(0.35f + x * 0.015f, 0.4f + y * 0.015f) != paper } }
                out += if (paper == plain() && hasLetter) LETTER else paper
            }
        }
        return out
    }

    /** All of the board. */
    private fun pixels(): IntArray {
        lateinit var out: IntArray
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            val all = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
            val at = boardAt(all)
            out = IntArray(at.width() * at.height()).also { to -> all.getPixels(to, 0, at.width(), at.left, at.top, at.width(), at.height()) }
        }
        return out
    }

    /** The three by three board, found by its frame on the canvas between the bar and the actions. */
    private fun boardAt(pixels: Bitmap): android.graphics.Rect {
        val canvas = argb(GridGround.STUDIO.tokens.canvas)
        val x = pixels.width / 2
        val top = (BAR until pixels.height).first { pixels.getPixel(x, it) != canvas }
        val y = top + 40
        val left = (0 until pixels.width).first { pixels.getPixel(it, y) != canvas }
        val right = (pixels.width - 1 downTo 0).first { pixels.getPixel(it, y) != canvas }
        return android.graphics.Rect(left, top, right + 1, top + (right - left) + 1)
    }

    private companion object {
        /** Under the pills in the room's bar, and over the board. */
        const val BAR = 46
        const val LETTER = 1
        const val AT = "2026-12-20T20:21:40.000Z"
        val LOG = KeystrokesResponse(
            9.0, List(9) { EndgameKeystroke(it, if (it < 4) "ann" else "bo", "A", it.toDouble(), correct = true, first = true) }, emptyList(),
        )
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = List(3) { Clue(listOf(1, 4, 5)[it], "Across", listOf(it * 3, it * 3 + 1, it * 3 + 2)) },
                down = List(3) { Clue(it + 1, "Down", listOf(it, it + 3, it + 6)) },
            ),
        )
    }
}
