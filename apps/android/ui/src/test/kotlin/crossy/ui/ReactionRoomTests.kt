// Reactions in a whole room (PROTOCOL.md section 9; design/solve/UX.md): the fan and its ways out, what is sent and how
// often, the stickers on the board and their life, what is felt, and what else in the room closes the fan or waits for
// it. The fan's own grammar is ReactionFanModelTests', a sticker's look StickerEnvelopeTests'.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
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
import crossy.protocol.ReactionMessage
import crossy.protocol.Role as SeatRole
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import java.time.Duration
import kotlin.math.abs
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
// A sticker lives by `reactionNow`, which Robolectric gives the phone's own clock only where it is asked to. The test moves it.
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi", instrumentedPackages = ["crossy.ui.ReactionModelKt"])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@OptIn(ExperimentalTestApi::class)
class ReactionRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private var emojis by mutableStateOf(ReactionPolicy.defaultSet)
    private val felt = mutableListOf<SolveHaptic>()
    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) {
            if (haptic == SolveHaptic.REACTION_SENT || haptic == SolveHaptic.REACTION_LANDED) felt += haptic
        }

        override fun keyTick() = Unit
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

    // MARK: Sending

    /** Opened by a tap, and a tap on one sends it from the square the cursor is on. */
    @Test
    fun aReactionGoesFromTheCursorsSquare_andIsOnTheBoardAtOnce_D24() {
        room()
        tapSquare(7)
        val rest = board()
        tap(reactKey())
        step(400)
        tap(emoji(1))
        step(300)
        assertEquals(listOf(emojis[1] to 7), sent())
        assertEquals(listOf(SolveHaptic.REACTION_SENT), felt)
        assertTrue("the server says nothing back, so the sticker is this phone's own", hasStickers(rest))
        emoji(1).assertDoesNotExist()
        step(6_000)
        assertFalse("five seconds and it is gone", hasStickers(rest))
    }

    @Test
    fun heldAndSlid_itIsSentWhereTheFingerIsLifted_andNowhereElse() {
        room()
        val key = middle(reactKey())
        compose.onRoot().performTouchInput { down(key) }
        step(600)
        val over = middle(emoji(2))
        compose.onRoot().performTouchInput { moveTo(over) }
        step(50)
        compose.onRoot().performTouchInput { up() }
        step(600)
        assertEquals(listOf(emojis[2] to 0), sent())
        emoji(2).assertDoesNotExist()
        compose.onRoot().performTouchInput { down(key) }
        step(600)
        compose.onRoot().performTouchInput { moveTo(key - Offset(0f, 300f)) }
        step(50)
        compose.onRoot().performTouchInput { up() }
        step(600)
        assertEquals(1, sent().size)
        emoji(2).assertDoesNotExist()
    }

    /** Five in a second, and one more sends nothing and shows nothing (PROTOCOL.md section 5). */
    @Test
    fun theSixthInASecondIsNotSent() {
        room()
        repeat(6) { react(it % 5) }
        assertEquals(5, sent().size)
        assertEquals(5, felt.size)
        step(1_100)
        react(0)
        assertEquals(6, sent().size)
    }

    @Test
    fun whoeverWatches_andWhoeverIsInARoomThatEnded_canReact() {
        room(role = SeatRole.SPECTATOR)
        react(0)
        assertEquals(1, sent().size)
        room(status = GameStatus.ABANDONED)
        react(0)
        assertEquals(1, sent().size)
    }

    @Test
    fun nothingIsSentBeforeTheRoomIsKnown() {
        room(isWelcomed = false)
        tap(reactKey())
        step(400)
        emoji(0).assertDoesNotExist()
        assertEquals(emptyList<Any>(), sent())
    }

    /** On the finished board the fan is another one, and what it sends is the same. */
    @Test
    fun aFinishedRoomReacts_andItsBoardShowsThem() {
        room(status = GameStatus.COMPLETED)
        step(3_000)
        val rest = board()
        react(0)
        step(300)
        assertEquals(listOf(emojis[0] to 0), sent())
        assertEquals(listOf(SolveHaptic.REACTION_SENT), felt)
        assertTrue(hasStickers(rest))
        step(6_000)
        assertFalse(hasStickers(rest))
    }

    @Test
    fun theFiveThatWereChosenMeanwhileAreInTheFan() {
        room()
        tap(reactKey())
        step(400)
        emojis = listOf("🦆", "🧀", "🎈", "🌵", "🍋")
        step(400)
        button(Copy.room.reactions.send(emoji = "🔥")).assertDoesNotExist()
        react(0)
        assertEquals(listOf("🦆" to 0), sent())
    }

    // MARK: Receiving

    /** Felt by whoever has the word it lands beside, and only seen across the board. */
    @Test
    fun aFriendsReaction_isFeltNearTheWord_andSeenAnywhere() {
        room()
        val rest = board()
        receive(17)
        assertEquals(emptyList<SolveHaptic>(), felt)
        assertTrue(hasStickers(rest))
        receive(6)
        assertEquals(listOf(SolveHaptic.REACTION_LANDED), felt)
        // The word is another now.
        tapSquare(20)
        receive(1)
        assertEquals(1, felt.size)
        receive(17)
        assertEquals(2, felt.size)
        assertEquals("nobody answers by itself", emptyList<Any>(), sent())
    }

    @Test
    fun whoeverTurnedThatOffFeelsNone() {
        room(isFelt = false)
        receive(1)
        assertEquals(emptyList<SolveHaptic>(), felt)
        react(0)
        assertEquals("their own they feel", listOf(SolveHaptic.REACTION_SENT), felt)
    }

    /** No snapshot has a sticker, so none takes one away (D24). */
    @Test
    fun aStickerOutlivesTheConnection() {
        room()
        val rest = board()
        receive(17)
        compose.runOnIdle { store.connectionLost() }
        step(100)
        compose.runOnIdle { store.receive(welcome(SeatRole.SOLVER, GameStatus.ONGOING)) }
        step(1_000)
        assertTrue(hasStickers(rest))
        step(5_000)
        assertFalse(hasStickers(rest))
    }

    // MARK: What closes the fan

    @Test
    fun theFanFoldsAfterThreeSeconds_andTheCallKeyKeepsIt() {
        room()
        tap(reactKey())
        step(2_500)
        emoji(0).assertExists()
        step(1_200)
        emoji(0).assertDoesNotExist()
        tap(reactKey())
        step(2_500)
        button(Copy.room.flare.button).performSemanticsAction(SemanticsActions.OnClick)
        step(2_500)
        emoji(0).assertExists()
        step(1_200)
        emoji(0).assertDoesNotExist()
    }

    /** The touch does what it does as if the fan were not there. */
    @Test
    fun aTouchBesideTheFanClosesIt_andLandsWhereItFell() {
        room()
        tap(reactKey())
        step(400)
        tapSquare(12)
        emoji(0).assertDoesNotExist()
        react(0)
        assertEquals(listOf(emojis[0] to 12), sent())
    }

    @Test
    fun escapeClosesTheFan_andTypesNothing_A8() {
        room()
        tap(reactKey())
        step(400)
        compose.onRoot().performKeyInput { pressKey(Key.Escape) }
        step(400)
        emoji(0).assertDoesNotExist()
        compose.onRoot().performKeyInput { pressKey(Key.B) }
        step(100)
        assertEquals("B", store.render.value.renderValue(0))
    }

    /** One hand holds Delete and the other opens the fan. */
    @Test
    fun openingTheFanStopsAHeldDelete_17_6() {
        room(letters = "ABCDE")
        tapSquare(4)
        button(Copy.solve.keys.delete).performTouchInput { down(center) }
        step(500)
        reactKey().performSemanticsAction(SemanticsActions.OnClick)
        step(50)
        val left = letters()
        step(2_000)
        assertEquals(left, letters())
        assertFalse("some of the word is left", left.isEmpty())
        button(Copy.solve.keys.delete).performTouchInput { up() }
    }

    // MARK: Harness

    private fun room(
        role: SeatRole = SeatRole.SOLVER, status: GameStatus = GameStatus.ONGOING, letters: String = "", isFelt: Boolean = true, isWelcomed: Boolean = true,
    ) {
        scenario?.close()
        store = GameStore().also { if (isWelcomed) it.receive(welcome(role, status, letters)) }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CrossyTheme(GridGround.STUDIO) { RoomScreen(store, PUZZLE, "Reactions", reactionEmojis = emojis, haptics = hand, receiveReactionHaptics = isFelt) }
            }
        }
        compose.mainClock.autoAdvance = false
        step(1_000)
    }

    private fun welcome(role: SeatRole, status: GameStatus, letters: String = "") = ServerMessage.Welcome(
        WelcomeMessage(
            1, WelcomeMessage.SelfIdentity("me", role),
            Board(
                seq = 1, status = status, firstFillAt = null, completedAt = "2027-01-01T19:58:00.000Z".takeIf { status == GameStatus.COMPLETED },
                abandonedAt = "2027-01-01T19:58:00.000Z".takeIf { status == GameStatus.ABANDONED },
                cells = List(25) { Cell(letters.getOrNull(it)?.toString() ?: "A".takeIf { status == GameStatus.COMPLETED }, null) }, checkedWrongCells = emptyList(), checkCount = 0,
                participants = listOf("me" to "Eleanor", "leon" to "Leon").mapIndexed { i, (id, name) ->
                    Participant(id, name, RoomColour.wire(i), if (i == 0) role else SeatRole.SOLVER, connected = true)
                },
                cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
            ),
        ),
    )

    private fun receive(cell: Int) {
        compose.runOnIdle { store.receive(ServerMessage.Reaction(ReactionMessage("leon", "🎉", cell))) }
        step(300)
    }

    /** In frames, on the test's clock and the phone's own at once: a sticker lives by the phone's. */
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

    private fun sent() = store.outbox.filterIsInstance<ClientMessage.React>().map { it.message.emoji to it.message.cell }

    private fun letters() = (0 until 5).mapNotNull { store.render.value.renderValue(it) }

    private fun button(name: String) = compose.onNode(hasContentDescription(name) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))

    private fun reactKey() = button(Copy.room.reactions.react)

    private fun emoji(i: Int) = button(Copy.room.reactions.send(emoji = emojis[i]))

    private fun tap(node: SemanticsNodeInteraction) {
        node.performTouchInput { down(center); up() }
        step(16)
    }

    /** Opens the fan and sends one, in no time. */
    private fun react(i: Int) {
        reactKey().performSemanticsAction(SemanticsActions.OnClick)
        step(64)
        emoji(i).performSemanticsAction(SemanticsActions.OnClick)
        step(16)
    }

    private fun middle(node: SemanticsNodeInteraction): Offset = node.fetchSemanticsNode().boundsInRoot.center

    private fun tapSquare(cell: Int) {
        val side = 411f / 5
        val node = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 5, rows = 5)))
        node.performTouchInput {
            val top = (height - side * 5) / 2
            val left = (width - side * 5) / 2
            val at = Offset(left + (cell % 5 + 0.5f) * side, top + (cell / 5 + 0.5f) * side)
            down(at)
            up()
        }
        step(400)
    }

    /** What is drawn where the board is, in a room being solved and in a finished one. */
    private fun board(): IntArray {
        lateinit var pixels: IntArray
        scenario!!.onActivity {
            val view = it.findViewById<View>(android.R.id.content)
            val picture = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { to -> view.draw(Canvas(to)) }
            pixels = IntArray(picture.width * 300).also { to -> picture.getPixels(to, 0, picture.width, 0, 100, picture.width, 300) }
        }
        return pixels
    }

    /** Whether something lies on the board that was not there at [rest]. The board's own light is never quite still. */
    private fun hasStickers(rest: IntArray): Boolean {
        fun far(a: Int, b: Int) = listOf(0, 8, 16).any { abs((a shr it and 0xFF) - (b shr it and 0xFF)) > 40 }
        return rest.zip(board()).count { (was, now) -> far(was, now) } > 60
    }

    private companion object {
        val PUZZLE = ClientPuzzle(
            rows = 5, cols = 5, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = List(5) { row -> Clue(if (row == 0) 1 else row + 5, "Across $row", List(5) { row * 5 + it }) },
                down = List(5) { col -> Clue(col + 1, "Down $col", List(5) { it * 5 + col }) },
            ),
        )
    }
}
