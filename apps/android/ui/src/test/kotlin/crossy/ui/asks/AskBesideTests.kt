// Asking and being asked, where that meets the rest of the room (design/solve/ASKING.md): the fan and half a rebus under
// a held square, a vote, whatever else has the clue's place, and what can be over the board. Asking itself is
// AskRoomTests', and what is asked, read and dismissed AskRoomModelTests'.

package crossy.ui.asks

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import androidx.activity.ComponentActivity
import androidx.activity.ComponentDialog
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.AskedNotice
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CheckVoteClosedMessage
import crossy.protocol.CheckVoteOpenedMessage
import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.protocol.GameAbandonedMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role as SeatRole
import crossy.protocol.RoomAsks
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.AmbientClock
import crossy.ui.ArrivalFailure
import crossy.ui.CrossyTheme
import crossy.ui.GridCamera
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.ReactionPolicy
import crossy.ui.RoomNotice
import crossy.ui.RoomNoticeModel
import crossy.ui.RoomScreen
import crossy.ui.SolveHaptic
import crossy.ui.SolveHapticPlayer
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.gridCursorDescription
import crossy.ui.inplace.Places
import java.time.Duration
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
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
import org.robolectric.shadows.ShadowDialog

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
class AskBesideTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var port: AskStandIn
    private lateinit var asks: AskRoomModel
    private lateinit var store: GameStore
    private lateinit var notices: RoomNoticeModel
    private var seq = 1
    private val felt = mutableListOf<SolveHaptic>()
    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) {
            if (haptic == SolveHaptic.ASKED || haptic == SolveHaptic.SQUARE_HELD) felt += haptic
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
        scope.cancel()
    }

    // MARK: Under a held square

    @Test
    fun aHeldSquareIsFeltOnce_andSoIsAnAskThatWent() {
        room()
        hold(4)
        assertEquals(listOf(SolveHaptic.SQUARE_HELD), felt)
        ask("Leon Fischer", about = "4 Across")
        assertEquals(listOf(SolveHaptic.SQUARE_HELD, SolveHaptic.ASKED), felt)
        port.refuses = ArrivalFailure.offline
        hold(4)
        ask("Leon Fischer", about = "4 Across")
        assertEquals("one that did not go is only said", listOf(SolveHaptic.SQUARE_HELD, SolveHaptic.ASKED, SolveHaptic.SQUARE_HELD), felt)
    }

    /** The cursor goes to the held square, so half a rebus is written first, and it goes out as any move does (A1). */
    @Test
    fun aHeldSquareWritesAnOpenRebus() {
        room()
        press(Copy.solve.rebus.start)
        press("Q")
        press("W")
        hold(4)
        assertEquals("QW", store.render.value.renderValue(0))
        text(Copy.asking.menu.everyone).assertExists()
        assertEquals(cursor(row = 2, column = 2), grid())
    }

    /** One finger has the fan open, and another holds a square: the menu is what the hands are on then. */
    @Test
    fun aHeldSquareTakesTheFanFromUnderAFinger() {
        room()
        val key = button(Copy.room.reactions.react).fetchSemanticsNode().boundsInRoot.center
        val square = board().fetchSemanticsNode().boundsInRoot.topLeft + at(4)
        val fire = Copy.room.reactions.send(emoji = ReactionPolicy.defaultSet[0])
        compose.onRoot().performTouchInput { down(0, key) }
        step(600)
        button(fire).assertExists()
        compose.onRoot().performTouchInput { down(1, square) }
        step(900)
        text(Copy.asking.menu.everyone).assertExists()
        button(fire).assertDoesNotExist()
    }

    /** Over its menu the two keys of a vote do not come up. */
    @Test
    fun aVoteWaitsForTheMenu() {
        room()
        hold(4)
        val vote = ++seq
        compose.runOnIdle { store.receive(ServerMessage.CheckVoteOpened(CheckVoteOpenedMessage(vote, "ana", listOf("ana", "me"), 2, later(30), "o", later(0)))) }
        step(1_500)
        key("Q").assertExists()
        ask("Leon Fischer", about = "4 Across")
        step(1_500)
        compose.onNode(hasContentDescription(Copy.check.vote.keepSolving) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)).assertExists()
    }

    // MARK: Beside whatever else has the clue's place (A25, A27)

    /** The small one is a guest at the end of the clue, and not of anything else that stands there. */
    @Test
    fun theSmallOneIsThereOnlyWhereTheClueIs() {
        room()
        receive()
        press("Q")
        step(600)
        small().assertExists()
        compose.runOnIdle { notices.post(RoomNotice.LINK_COPIED) }
        step(400)
        small().assertDoesNotExist()
        press("W")
        step(600)
        small().assertExists()
        act(button(Copy.room.roster.label(count = 3)))
        step(800)
        act(compose.onNode(hasContentDescription("Ana, ", substring = true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)))
        step(400)
        small().assertDoesNotExist()
        act(button(Copy.room.around.back))
        step(800)
        small().assertExists()
        val vote = ++seq
        compose.runOnIdle {
            store.receive(ServerMessage.CheckVoteOpened(CheckVoteOpenedMessage(vote, "ana", listOf("ana", "me"), 2, later(30), "o", later(0))))
            store.receive(ServerMessage.CheckVoteClosed(CheckVoteClosedMessage(++seq, vote, "failed", later(0), "EXPIRED")))
        }
        step(400)
        text(Copy.check.vote.ended(reason = "expired")).assertExists()
        small().assertDoesNotExist()
    }

    /** Nothing of it is drawn there either: the bar is as it would be with nobody asking. */
    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun aMessageHasTheWholeBar() {
        val bars = listOf(false, true).map { isAsked ->
            scenario?.close()
            room()
            if (isAsked) receive()
            press("Q")
            step(600)
            compose.runOnIdle { notices.post(RoomNotice.LINK_COPIED) }
            step(900)
            bar()
        }
        assertEquals(bars[0], bars[1])
    }

    /** An Undo that stands small stands beside it. */
    @Test
    fun aSmallUndoIsClearOfTheSmallOne() {
        room()
        receive()
        press("Q")
        step(600)
        compose.runOnIdle { notices.keep("Inviting Sunday crew", onHeld = {}, onAway = {}, onUndo = {}) }
        step(400)
        press("W")
        step(900)
        val undo = button("Inviting Sunday crew", isPart = true).fetchSemanticsNode().boundsInRoot
        val asked = small().fetchSemanticsNode().boundsInRoot
        assertTrue("$undo and $asked", undo.right <= asked.left)
    }

    // MARK: What can be over the board (A14)

    /** It waits for the board, and is whole when it is first seen. */
    @Test
    fun anAskUnderTheRoomsFacts_isWholeOnceTheyAreClosed() {
        room()
        facts()
        receive()
        line().assertDoesNotExist()
        closeFacts()
        line().assertExists()
    }

    /** Somebody who went to a clue and then opened something over it has been there. */
    @Test
    fun theWayBackIsGoneOnceSomethingIsOverTheBoard() {
        room()
        receive()
        act(line())
        step(300)
        text(Copy.room.flare.back(label = "1 Across")).assertExists()
        act(compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show)))
        step(800)
        line().assertDoesNotExist()
        scenario!!.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        step(1_000)
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show)).assertExists()
        line().assertDoesNotExist()
        small().assertDoesNotExist()
    }

    /** Going is a move like any other, so half a rebus is written first (REBUS.md R13). */
    @Test
    fun goingWritesAnOpenRebus() {
        room()
        press(Copy.solve.rebus.start)
        press("Q")
        press("W")
        receive()
        act(line())
        step(300)
        assertEquals("QW", store.render.value.renderValue(0))
        assertEquals(cursor(row = 1, column = 2, across = false), grid())
    }

    /** Pressed from a notification with the room open: whatever is over the board goes, and the cursor is there (A18). */
    @Test
    fun landingInAnOpenRoom_bringsTheBoardBack() {
        room()
        facts()
        text(Copy.asking.mute.mute).assertExists()
        compose.runOnIdle { asks.land(ClueName(3, Direction.DOWN)) }
        step(1_000)
        text(Copy.asking.mute.mute).assertDoesNotExist()
        assertEquals(cursor(row = 1, column = 3, across = false), grid())
    }

    // MARK: The end, and leaving (A13)

    @Test
    fun theEndOfTheGameTakesTheLineAndTheMarks() {
        room()
        receive()
        line().assertExists()
        compose.runOnIdle { store.receive(ServerMessage.GameAbandoned(GameAbandonedMessage(++seq, later(0), by = "ana"))) }
        step(600)
        line().assertDoesNotExist()
        small().assertDoesNotExist()
        compose.runOnIdle { assertTrue(asks.book.asks.isEmpty()) }
    }

    /** The reader is on a clue that was filled in when it was asked about, and leaves the room from it. */
    @Test
    fun leavingTheRoomIsLeavingItsClue() {
        room(letters = "ABC......", waits = RoomAsks(muted = false, asks = listOf(AskSample.ask(ClueName(1, Direction.ACROSS), by = "leon", wasFilled = true))))
        assertEquals(0, port.visited.size)
        scenario!!.close()
        scenario = null
        shadowOf(android.os.Looper.getMainLooper()).idle()
        assertEquals(listOf(ClueName(1, Direction.ACROSS)), port.visited.map { it.clue })
    }

    @Test
    fun aScreenReaderHearsWhoAsked_once() {
        val access = shadowOf(ApplicationProvider.getApplicationContext<android.app.Application>().getSystemService(AccessibilityManager::class.java))
        access.setEnabled(true)
        room()
        receive()
        step(2_000)
        val said = access.sentAccessibilityEvents.filter { it.eventType == AccessibilityEvent.TYPE_ANNOUNCEMENT }.flatMap { event -> event.text.map { it.toString() } }
        assertEquals(listOf(Copy.asking.askedClue(names = "Leon Fischer", label = "2 Down", clue = "Tea, in Tours")), said)
    }

    // MARK: Harness

    private fun room(letters: String = ".........", waits: RoomAsks = RoomAsks(muted = false, asks = emptyList())) {
        port = AskStandIn(waits)
        store = GameStore().also { it.receive(welcome(letters)) }
        val clock = { compose.mainClock.currentTime / 1000.0 }
        notices = RoomNoticeModel(Places(scope), "g1")
        asks = AskRoomModel(port, scope, clock = clock, gameId = "g1", dismissals = AskDismissals(scope, places = notices.places) { _, _, _ -> true })
        asks.say = notices::post
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { CrossyTheme(GridGround.STUDIO) { RoomScreen(store, AskSample.puzzle, "Asking", notices = notices, flareClock = clock, asks = asks, haptics = hand) } }
        }
        compose.mainClock.autoAdvance = false
        step(1_000)
    }

    private fun welcome(letters: String) = ServerMessage.Welcome(
        WelcomeMessage(
            1, WelcomeMessage.SelfIdentity("me", SeatRole.SOLVER),
            Board(
                seq = seq, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = letters.map { if (it == '.') Cell(null, null) else Cell("$it", "ana") },
                checkedWrongCells = emptyList(), checkCount = 0,
                participants = listOf(
                    Participant("me", "Eleanor", RoomColour.wire(1), SeatRole.SOLVER, connected = true), Participant("ana", "Ana", RoomColour.wire(2), SeatRole.SOLVER, connected = true),
                    Participant("leon", "Leon Fischer", RoomColour.wire(3), SeatRole.HOST, connected = false),
                ),
                cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
            ),
        ),
    )

    private fun receive() {
        compose.runOnIdle { store.receive(ServerMessage.Asked(AskedNotice("leon", ClueName(2, Direction.DOWN), AskSample.time(1)))) }
        step(400)
    }

    private fun later(seconds: Long) = java.time.Instant.now().plusSeconds(seconds).toString()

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

    private fun text(words: String) = compose.onNode(hasText(words))

    private fun button(name: String, isPart: Boolean = false) =
        compose.onNode(hasContentDescription(name, substring = isPart) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))

    private fun key(letter: String) = button(letter)

    private fun line() = compose.onNode(hasContentDescription(Copy.asking.askedClue(names = "Leon Fischer", label = "2 Down", clue = "Tea, in Tours")))

    /** The mark on the clue the reader is on says the same, and is nothing to press. */
    private fun small() = button(Copy.asking.asked(names = "Leon Fischer", label = "2 Down"))

    private fun act(node: SemanticsNodeInteraction) {
        node.performSemanticsAction(SemanticsActions.OnClick)
        step(64)
    }

    private fun press(name: String) {
        button(name).performTouchInput { down(center); up() }
        step(64)
    }

    private fun ask(person: String, about: String) {
        act(compose.onNode(hasContentDescription(Copy.asking.menu.person(name = person, label = about))))
        step(400)
    }

    /** The room's facts, over the board. */
    private fun facts() {
        press(Copy.room.clock.live(connection = "live", time = AmbientClock.display(0)))
        step(1_000)
    }

    private fun closeFacts() {
        // A sheet is a window of its own, with its own back.
        compose.runOnIdle { (ShadowDialog.getLatestDialog() as ComponentDialog).onBackPressedDispatcher.onBackPressed() }
        step(1_000)
    }

    private fun board() = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))

    private fun grid(): String? = board().fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription)

    private fun cursor(row: Int, column: Int, across: Boolean = true) = gridCursorDescription(row, column, letter = null, across)

    /** What is drawn where the clue bar is. */
    private fun bar(): List<Int> {
        val words = text(Copy.room.share.copied).fetchSemanticsNode().boundsInRoot
        lateinit var pixels: IntArray
        scenario!!.onActivity {
            val view = it.findViewById<View>(android.R.id.content)
            val all = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { to -> view.draw(Canvas(to)) }
            pixels = IntArray(all.width * words.height.toInt()).also { to -> all.getPixels(to, 0, all.width, 0, words.top.toInt(), all.width, words.height.toInt()) }
        }
        return pixels.toList()
    }

    /** The middle of a square, on the board. */
    private fun at(cell: Int): Offset {
        val size = board().fetchSemanticsNode().size
        val cam = GridCamera.initial(size.width.toFloat(), size.height.toFloat(), 3, 3)
        val side = GridModule.UNIT * cam.scale
        return Offset(cam.offsetX + (cell % 3 + 0.5f) * side, cam.offsetY + (cell / 3 + 0.5f) * side)
    }

    private fun hold(cell: Int) {
        val square = at(cell)
        board().performTouchInput { down(square) }
        step(700)
        board().performTouchInput { up() }
        step(400)
    }
}
