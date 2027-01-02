// Calling the room and being called, where that meets the rest of the room (design/solve/FLARE.md): the fan the key
// stands in, the clue bar, the room's own bar, the board with its camera, and what can be over it. The call itself is
// RoomFlareTests', whose turn it is beside an ask AskRoomTests'.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.provider.Settings
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import androidx.activity.ComponentActivity
import androidx.activity.ComponentDialog
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.text.TextLayoutResult
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CheckVoteClosedMessage
import crossy.protocol.CheckVoteOpenedMessage
import crossy.protocol.ClientMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.Direction
import crossy.protocol.FlareNotice
import crossy.protocol.GameAbandonedMessage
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
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowDialog

@RunWith(RobolectricTestRunner::class)
// A sticker lives by `reactionNow`, which Robolectric gives the phone's own clock only where it is asked to. The test moves it.
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi", instrumentedPackages = ["crossy.ui.ReactionModelKt"])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@OptIn(ExperimentalTestApi::class)
class RoomCallTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private var seq = 1
    private var size = 5
    private var name = "Leon"
    private val felt = mutableListOf<SolveHaptic>()
    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) {
            if (haptic == SolveHaptic.FLARE_SENT) felt += haptic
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

    // MARK: The fan, which the key stands in

    /** It stays, so that the key is seen to rest, and folds in its own time. */
    @Test
    fun theFanStandsThroughACall_F5() {
        room()
        openFan()
        step(2_000)
        act(callKey())
        assertEquals(1, flares())
        assertEquals(listOf(SolveHaptic.FLARE_SENT), felt)
        step(2_500)
        callKey().assertExists()
        step(1_200)
        callKey().assertDoesNotExist()
    }

    @Test
    fun theFanClosingUnderAHold_sendsNothing_F2() {
        room()
        openFan()
        hold(200)
        compose.onRoot().performKeyInput { pressKey(Key.Escape) }
        step(1_000)
        assertEquals(0, flares())
        compose.onRoot().performTouchInput { up() }
        step(300)
        assertEquals(0, flares())
    }

    @Test
    fun theGameEndingUnderAHold_sendsNothing_F2() {
        room()
        openFan()
        hold(200)
        compose.runOnIdle { store.receive(ServerMessage.GameAbandoned(GameAbandonedMessage(++seq, TIME, by = "leon"))) }
        step(1_000)
        assertEquals(0, flares())
        callKey().assertDoesNotExist()
        compose.onRoot().performTouchInput { up() }
    }

    // MARK: The clue bar, and the room's own

    /** On Android a call stands in the room's own bar, so the clue keeps its place and no press has to give it back
     *  (design/solve/ASKING.md A27). */
    @Test
    fun aCallTakesNothingFromTheClue_andMovesNothing_F11_F13() {
        room()
        val were = places()
        call()
        assertEquals(were, places())
        text("Across 0").assertExists()
        press("Q")
        step(400)
        here().assertExists()
        assertEquals("Q", store.render.value.renderValue(0))
        assertEquals(were, places())
    }

    /** What the sender is told is a guest in the clue bar like any other. */
    @Test
    fun whatTheSenderIsToldGoesAtTheNextKey_A27() {
        room()
        openFan()
        act(callKey())
        step(400)
        text(Copy.room.flare.sent(label = "1 Across")).assertExists()
        press("Q")
        step(600)
        text(Copy.room.flare.sent(label = "1 Across")).assertDoesNotExist()
        clue().assertExists()
    }

    /** A person who is pressed, and what a vote came to, have the clue's place, and the call has the room's bar. */
    @Test
    fun aCallIsBesideWhateverHasTheCluesPlace() {
        room()
        act(button(Copy.room.roster.label(count = 2)))
        step(800)
        compose.onNode(hasContentDescription("Leon, ", substring = true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)).performSemanticsAction(SemanticsActions.OnClick)
        step(400)
        call()
        text("Leon").assertExists()
        here().assertExists()
        act(button(Copy.room.around.back))
        step(600)
        val vote = ++seq
        compose.runOnIdle {
            store.receive(ServerMessage.CheckVoteOpened(CheckVoteOpenedMessage(vote, "leon", listOf("leon", "me"), 2, TIME, "o", TIME)))
            store.receive(ServerMessage.CheckVoteClosed(CheckVoteClosedMessage(++seq, vote, "failed", TIME, "EXPIRED")))
        }
        step(600)
        text(Copy.check.vote.ended(reason = "expired")).assertExists()
        here().assertExists()
    }

    /** The clue's words give way first (F11), on a small phone at the largest text as well. */
    @Test
    @Config(qualifiers = "w360dp-h640dp-mdpi")
    fun whoIsHere_andTheCluesNumber_areWholeAtTheLargestText_F11() {
        RuntimeEnvironment.setFontScale(2f)
        for (name in listOf("Leon", "Wilhelmina Fitzwilliam-Oyelaran")) {
            this.name = name
            room(size = 15)
            call(cell = 15 * 14)
            assertWhole(Copy.room.flare.here(names = name, count = 1))
            assertWhole("29A")
        }
    }

    /** The way back has a line of its own under them where one line is not enough. */
    @Test
    @Config(qualifiers = "w360dp-h640dp-mdpi")
    fun theWayBackLeavesWhoIsHereWhole_F11_F12() {
        for ((scale, name) in listOf(1f to "Leon", 1f to "Wilhelmina Fitzwilliam-Oyelaran", 2f to "Leon", 2f to "Wilhelmina Fitzwilliam-Oyelaran")) {
            RuntimeEnvironment.setFontScale(scale)
            this.name = name
            room(size = 15)
            call(cell = 15 * 14)
            act(compose.onNode(hasContentDescription(Copy.room.flare.goTo(label = "29 Across"))))
            step(300)
            for (words in listOf(Copy.room.flare.here(names = name, count = 1), "29A", Copy.room.flare.back(label = "1 Across"))) assertWhole(words)
            act(back())
            assertEquals("$scale, $name", gridCursorDescription(row = 1, column = 1, letter = null, isAcross = true), board().fetchSemanticsNode().config[SemanticsProperties.StateDescription])
        }
    }

    // MARK: The board and its camera

    @Test
    fun theCalledWordIsMarked_andTheMarksGoWithTheLine_F8_F10() {
        room()
        assertEquals(0, marked())
        call()
        assertTrue("${marked()}", marked() > 2_000)
        step(5_500)
        assertEquals(0, marked())
        here().assertDoesNotExist()
    }

    /** What is not of the call steps back for a breath, a friend's sticker with it, and is then as it was. The called word
     *  stays forward. */
    @Test
    fun theBoardStepsBackForABreath_F9() {
        room()
        compose.runOnIdle { store.receive(ServerMessage.Reaction(ReactionMessage("leon", "🎉", 17))) }
        step(1_300)
        val paper = paper()
        val sticker = contrast(17)
        call()
        assertTrue(paper != paper())
        val word = square(CALLED + 1).last()
        assertTrue("$sticker, then ${contrast(17)}", contrast(17) < sticker / 2)
        step(1_200)
        assertEquals(word, square(CALLED + 1).last())
        assertEquals(paper, paper())
        assertTrue(contrast(17) > sticker * 0.8)
    }

    @Test
    fun withLessMotionTheBoardStaysAsItIs_andTheMarksAreThere_F17() {
        val resolver = ApplicationProvider.getApplicationContext<android.app.Application>().contentResolver
        Settings.Global.putFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        room()
        val paper = paper()
        call()
        assertEquals(paper, paper())
        assertTrue(marked() > 2_000)
    }

    /** Zoomed in somewhere else, the reader is told of a call and not taken to it, and going there brings it in sight. Two
     *  are there, since the square the reader goes to is then their own (F8). */
    @Test
    fun onAZoomedBoard_goingBringsTheCallIntoSight_F7_F12() {
        room(size = 15)
        zoomIn()
        call(cell = 15 * 14 + 12)
        call(cell = 15 * 14 + 13, by = "me-too")
        assertEquals("nothing moves by itself", 0, marked())
        act(compose.onNode(hasContentDescription(Copy.room.flare.goTo(label = "29 Across"))))
        step(1_500)
        assertTrue("${marked()}", marked() > 200)
    }

    /** Going is a move like any other, so half a rebus is written first (REBUS.md R13). */
    @Test
    fun goingWritesAnOpenRebus_F12() {
        room()
        press(Copy.solve.rebus.start)
        press("Q")
        press("W")
        call()
        act(compose.onNode(hasContentDescription(Copy.room.flare.goTo(label = "7 Across"))))
        step(300)
        assertEquals("QW", store.render.value.renderValue(0))
        press("Z")
        assertEquals("Z", store.render.value.renderValue(CALLED))
    }

    @Test
    fun theWayBackIsThereForFourSeconds_F12() {
        room()
        call()
        act(compose.onNode(hasContentDescription(Copy.room.flare.goTo(label = "7 Across"))))
        step(3_000)
        back().assertExists()
        step(1_400)
        back().assertDoesNotExist()
    }

    // MARK: What can be over the board

    @Test
    fun aCallUnderTheRoomsFacts_isNotKept_F16() {
        room()
        button(Copy.room.clock.live(connection = "live", time = AmbientClock.display(0))).performTouchInput { down(center); up() }
        step(1_000)
        call()
        assertEquals(0, flaresShown())
        closeFacts()
        assertEquals(0, flaresShown())
    }

    @Test
    fun aCallWhileTheAppIsBehindAnother_isNotKept_F16() {
        room()
        scenario!!.moveToState(Lifecycle.State.STARTED)
        call()
        scenario!!.moveToState(Lifecycle.State.RESUMED)
        step(600)
        here().assertDoesNotExist()
        assertEquals(0, marked())
    }

    /** At once, and not in their own time. */
    @Test
    fun theGameEndingClearsTheCall_F10() {
        room()
        call()
        compose.runOnIdle { store.receive(ServerMessage.GameAbandoned(GameAbandonedMessage(++seq, TIME, by = "leon"))) }
        step(100)
        here().assertDoesNotExist()
        assertEquals(0, marked())
    }

    @Test
    fun aNewerCallForAnotherWordTakesItsPlace_F14() {
        room()
        call()
        step(3_000)
        call(cell = 2, across = false)
        text("3D").assertExists()
        text("7A").assertDoesNotExist()
        step(4_000)
        here().assertExists()
    }

    /** The store keeps none of it, so neither a lost connection nor the next snapshot takes it away. */
    @Test
    fun aCallOutlivesTheConnection_F16() {
        room()
        call()
        compose.runOnIdle {
            store.connectionLost()
            store.receive(welcome())
        }
        step(1_000)
        here().assertExists()
        step(4_500)
        here().assertDoesNotExist()
    }

    /** Once for a call, and once more for whoever joins it. */
    @Test
    fun aScreenReaderHearsWhoIsHere_F18() {
        val access = shadowOf(ApplicationProvider.getApplicationContext<android.app.Application>().getSystemService(AccessibilityManager::class.java))
        access.setEnabled(true)
        room()
        call()
        call(cell = CALLED + 1, by = "me-too")
        step(6_000)
        val said = access.sentAccessibilityEvents.filter { it.eventType == AccessibilityEvent.TYPE_ANNOUNCEMENT }.flatMap { event -> event.text.map { it.toString() } }
        fun words(names: String, count: Int) = Copy.room.flare.announce(names = names, count = count, label = "7 Across", clue = "Across 2")
        assertEquals(listOf(words("Leon", 1), words("Leon and ${Copy.common.someone}", 2)), said)
    }

    // MARK: Harness

    private fun room(size: Int = 5) {
        scenario?.close()
        this.size = size
        store = GameStore().also { it.receive(welcome()) }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CrossyTheme(GridGround.STUDIO) { RoomScreen(store, puzzle(size), "Calling", haptics = hand, flareClock = { compose.mainClock.currentTime / 1000.0 }) }
            }
        }
        compose.mainClock.autoAdvance = false
        step(1_000)
    }

    /** Words all the way across and down, numbered as they are on paper. */
    private fun puzzle(size: Int) = ClientPuzzle(
        rows = size, cols = size, blocks = emptyList(), circles = emptyList(),
        clues = Clues(
            across = List(size) { row -> Clue(if (row == 0) 1 else size + row, "Across $row", List(size) { row * size + it }) },
            down = List(size) { col -> Clue(col + 1, "Down $col", List(size) { it * size + col }) },
        ),
    )

    private fun welcome() = ServerMessage.Welcome(
        WelcomeMessage(
            1, WelcomeMessage.SelfIdentity("me", SeatRole.SOLVER),
            Board(
                seq = seq, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(size * size) { Cell(null, null) },
                checkedWrongCells = emptyList(), checkCount = 0,
                participants = listOf("me" to "Eleanor", "leon" to name).mapIndexed { i, (id, name) -> Participant(id, name, RoomColour.wire(i), SeatRole.SOLVER, connected = true) },
                cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
            ),
        ),
    )

    /** Somebody calls, and the board is as far back as it goes. */
    private fun call(cell: Int = CALLED, across: Boolean = true, by: String = "leon") {
        compose.runOnIdle { store.receive(ServerMessage.Flare(FlareNotice(by, cell, if (across) Direction.ACROSS else Direction.DOWN))) }
        step(400)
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

    private fun flares() = store.outbox.count { it is ClientMessage.Flare }

    private fun text(words: String) = compose.onNode(hasText(words))

    private fun button(name: String) = compose.onNode(hasContentDescription(name) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))

    private fun here() = text(Copy.room.flare.here(names = "Leon", count = 1))

    /** Every letter of it can be read, in the line, which is over all else that says the same. */
    private fun assertWhole(words: String) {
        val said = compose.onAllNodes(hasText(words), useUnmergedTree = true)
        val node = said[said.fetchSemanticsNodes().withIndex().minBy { it.value.boundsInRoot.top }.index]
        val laid = mutableListOf<TextLayoutResult>()
        compose.runOnIdle { node.fetchSemanticsNode().config[SemanticsActions.GetTextLayoutResult].action!!(laid) }
        val text = laid.single()
        assertFalse("$words is cut off", text.multiParagraph.didExceedMaxLines || (0 until text.lineCount).any(text::isLineEllipsized))
        assertTrue("$words is taller than it has", text.multiParagraph.height <= text.size.height + 1)
        assertTrue("$words is wider than it has", (0 until text.lineCount).all { text.getLineRight(it) <= text.size.width + 1 })
        val (seen, all) = node.fetchSemanticsNode().boundsInRoot to node.getUnclippedBoundsInRoot()
        assertTrue("$words is in the room's bar", seen.top < board().fetchSemanticsNode().boundsInRoot.top)
        assertEquals("$words is clipped", all.right.value - all.left.value, seen.width, 1f)
        assertEquals("$words is clipped", all.bottom.value - all.top.value, seen.height, 1f)
    }

    private fun flaresShown() = compose.onAllNodes(hasText(Copy.room.flare.here(names = "Leon", count = 1))).fetchSemanticsNodes().size

    private fun back() = compose.onNode(hasContentDescription(Copy.room.flare.back(label = "1 Across")))

    private fun callKey() = button(Copy.room.flare.button)

    private fun clue() = compose.onNode(hasStateDescription(Copy.solve.clueList.show))

    private fun closeFacts() {
        // A sheet is a window of its own, with its own back.
        compose.runOnIdle { (ShadowDialog.getLatestDialog() as ComponentDialog).onBackPressedDispatcher.onBackPressed() }
        step(1_000)
    }

    private fun board() = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = size, rows = size)))

    private fun places() = listOf(board(), clue()).map { it.fetchSemanticsNode().boundsInRoot }

    private fun act(node: androidx.compose.ui.test.SemanticsNodeInteraction) {
        node.performSemanticsAction(SemanticsActions.OnClick)
        step(64)
    }

    private fun press(name: String) {
        button(name).performTouchInput { down(center); up() }
        step(64)
    }

    private fun openFan() {
        act(button(Copy.room.reactions.react))
        step(400)
    }

    /** A finger comes down on the call key, and stays. */
    private fun hold(millis: Long) {
        val key = callKey().fetchSemanticsNode().boundsInRoot.center
        compose.onRoot().performTouchInput { down(key) }
        step(millis)
    }

    /** Two fingers part over the board's first squares. */
    private fun zoomIn() {
        val middle = board().fetchSemanticsNode().boundsInRoot.topLeft + Offset(90f, 90f)
        compose.onRoot().performTouchInput {
            down(0, middle - Offset(20f, 0f))
            down(1, middle + Offset(20f, 0f))
            for (i in 1..10) {
                updatePointerTo(0, middle - Offset(20f + 6 * i, 0f))
                updatePointerTo(1, middle + Offset(20f + 6 * i, 0f))
                move()
            }
            up(0)
            up(1)
        }
        step(600)
    }

    private fun picture(): Bitmap {
        lateinit var picture: Bitmap
        scenario!!.onActivity {
            val view = it.findViewById<View>(android.R.id.content)
            picture = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { to -> view.draw(Canvas(to)) }
        }
        return picture
    }

    /** How much of the board is solid in the caller's colour, which is only ever the square they called from. */
    private fun marked(): Int {
        val colour = FlarePaint.solid(GridGround.STUDIO.rosterColor(puckIdentity("leon", RoomColour.wire(1))), GridGround.STUDIO).fill.toColor().toArgb()
        val all = picture()
        val frame = board().fetchSemanticsNode().boundsInRoot
        val pixels = IntArray(all.width * frame.height.toInt()).also { all.getPixels(it, 0, all.width, 0, frame.top.toInt(), all.width, frame.height.toInt()) }
        return pixels.count { it == colour }
    }

    /** A square's pixels on the whole board, a little in from its lines. */
    private fun square(cell: Int): List<Int> {
        val all = picture()
        val frame = board().fetchSemanticsNode().boundsInRoot
        val side = minOf(frame.width, frame.height) / size
        val left = frame.center.x - side * size / 2 + cell % size * side
        val top = frame.center.y - side * size / 2 + cell / size * side
        return (4 until side.toInt() - 4 step 3).flatMap { x -> (4 until side.toInt() - 4 step 3).map { y -> all.getPixel((left + x).toInt(), (top + y).toInt()) } }
    }

    /** The paper of a square that nothing is in or on. */
    private fun paper() = square(18).last()

    /** How far what is in a square is from the paper beside it. */
    private fun contrast(cell: Int): Int {
        val paper = paper()
        return square(cell).maxOf { one -> listOf(0, 8, 16).maxOf { abs((one shr it and 0xFF) - (paper shr it and 0xFF)) } }
    }

    private companion object {
        /** In the third row, where the cursor is not. */
        const val CALLED = 11
        const val TIME = "2027-01-01T20:00:00.000Z"
    }
}
