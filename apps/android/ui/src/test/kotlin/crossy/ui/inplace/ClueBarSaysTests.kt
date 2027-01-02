// What a room has to say, in its clue bar, through the real RoomScreen: nothing in the room moves for it, whoever types
// has their clue back, and an Undo that is still open is small at the bar's end.

package crossy.ui.inplace

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.ArrivalFailure
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.RoomNotice
import crossy.ui.RoomNoticeModel
import crossy.ui.RoomScreen
import crossy.ui.SlotTextSize
import crossy.ui.SlotTypeScale
import crossy.ui.asks.AskSample
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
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
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
class ClueBarSaysTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val places = Places(scope)
    private val notices = RoomNoticeModel(places, "g")
    private lateinit var store: GameStore

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        android.provider.Settings.Global.putFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
        scope.cancel()
    }

    private fun open(role: crossy.protocol.Role = crossy.protocol.Role.SOLVER, status: GameStatus = GameStatus.ONGOING, puzzle: ClientPuzzle = AskSample.puzzle) {
        scenario?.close()
        store = GameStore().also {
            it.receive(
                ServerMessage.Welcome(
                    WelcomeMessage(
                        1, WelcomeMessage.SelfIdentity("me", role),
                        Board(
                            seq = 1, status = status, firstFillAt = null, completedAt = "2026-12-22T19:58:00.000Z".takeIf { status == GameStatus.COMPLETED }, abandonedAt = null,
                            cells = List(9) { Cell("A".takeIf { status == GameStatus.COMPLETED }, null) }, checkedWrongCells = emptyList(), checkCount = 0,
                            participants = listOf(Participant("me", "You", "#000001", role, connected = true)), cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
                        ),
                    ),
                ),
            )
        }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { CrossyTheme(GridGround.STUDIO) { RoomScreen(store, puzzle, "Room", notices = notices, gameId = "g") } }
        }
        compose.waitForIdle()
    }

    private fun say(block: () -> Unit) {
        scenario!!.onActivity { block() }
        compose.waitForIdle()
    }

    private fun key(letter: String) {
        compose.onNode(hasContentDescription(letter) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)).performClick()
        compose.waitForIdle()
    }

    private fun clue() = compose.onNode(hasStateDescription(Copy.solve.clueList.show))
    private fun board() = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))

    @Test
    fun theBarSaysIt_overTheClue_andNothingInTheRoomMoves() {
        open()
        val bar = clue().getBoundsInRoot()
        val was = board().getBoundsInRoot()
        say { notices.post(RoomNotice.END_GAME_FAILED) }
        val words = compose.onNode(hasText(Copy.room.endGame.failed)).assertIsDisplayed().getBoundsInRoot()
        assertTrue("$words in $bar", words.top >= bar.top && words.bottom <= bar.bottom)
        clue().assertDoesNotExist()
        assertEquals(was, board().getBoundsInRoot())
    }

    @Test
    fun theNextKeyGivesTheClueBack_andTheKeyTypes() {
        open()
        say { notices.post(RoomNotice.TV_CONNECTED) }
        key("Q")
        compose.onNode(hasText(Copy.remote.tv.connected)).assertDoesNotExist()
        clue().assertIsDisplayed()
        assertEquals("Q", store.render.value.renderValue(0))
        assertTrue(places.said.isEmpty())
    }

    /** The clue comes first (design/solve/ASKING.md A27): by a key under the letters, a square, a swipe and the words
     *  themselves, as by a letter. */
    @Test
    fun everyPressGivesTheClueBack_A27() {
        val presses = listOf(
            "the next clue" to { compose.onNode(hasContentDescription(Copy.solve.nextClue)).performClick() },
            "a square" to { board().performTouchInput { click(center) } },
            "a swipe" to { board().performTouchInput { swipe(center, center + Offset(120f, 0f), durationMillis = 120) } },
            "the words" to { compose.onNode(hasText(Copy.room.endGame.failed)).performClick() },
        )
        for ((name, press) in presses) {
            open()
            say { notices.post(RoomNotice.END_GAME_FAILED) }
            clue().assertDoesNotExist()
            press()
            compose.waitForIdle()
            clue().assertIsDisplayed()
            compose.onNode(hasContentDescription(Copy.room.endGame.failed)).assertExists("$name leaves why it failed small")
            say { notices.dismiss() }
        }
    }

    @Test
    fun anUndoStaysSmallAtTheEnd_clearOfTheClue_andIsStillUndo() {
        open()
        var undone = 0
        say { places.post("Dismissed 1 Across", Place.Room("g")) { undone += 1 } }
        key("Q")
        clue().assertIsDisplayed()
        val undo = compose.onNode(hasContentDescription("${Copy.asking.dismiss.undo}. Dismissed 1 Across")).assertIsDisplayed()
        val tile = undo.getBoundsInRoot()
        val bar = clue().getBoundsInRoot()
        assertTrue("$tile at the end of $bar", tile.right <= bar.right && tile.left > bar.right - 72.dp && tile.right - tile.left >= 48.dp)
        val words = compose.onNode(hasText("Sharp turn"), useUnmergedTree = true).getBoundsInRoot()
        assertTrue("$words and $tile", words.right <= tile.left)
        undo.performClick()
        compose.waitForIdle()
        assertEquals(1, undone)
        assertTrue(places.said.isEmpty())
    }

    /** Three lines are the most the clue has, and the bar holds them, beside what is small at its end as well. */
    @Test
    fun atTheLargestText_theClueBesideASmallUndo_isWholeInTheBar_A27() {
        RuntimeEnvironment.setFontScale(2f)
        // Text has no width here, so the lines are broken by hand.
        val words = "Drawn at\nthe end of\na long game"
        val clues = AskSample.puzzle.clues
        open(puzzle = AskSample.puzzle.copy(clues = clues.copy(across = listOf(clues.across[0].copy(text = words)) + clues.across.drop(1))))
        say { places.post("Dismissed 1 Across", Place.Room("g"), standsAside = true) {} }
        val bar = clue().getBoundsInRoot()
        val laid = compose.onNode(hasText(words), useUnmergedTree = true).getBoundsInRoot()
        assertEquals("three lines as tall as the bar was made for", 3 * SlotTypeScale.of(SlotTextSize.ACCESSIBILITY_5).clueLine, (laid.bottom - laid.top).value, 1f)
        assertTrue("$laid in $bar", laid.top >= bar.top && laid.bottom <= bar.bottom)
    }

    @Test
    fun aFailureStaysSmallToo_andAPressOpensItAgain() {
        open()
        say { notices.post(RoomNotice.SHARE_CARD_FAILED) }
        key("Q")
        clue().assertIsDisplayed()
        compose.onNode(hasContentDescription(Copy.share.card.failed)).performClick()
        compose.waitForIdle()
        clue().assertDoesNotExist()
        compose.onNode(hasText(Copy.share.card.failed)).assertIsDisplayed()
    }

    @Test
    fun aFingerThrowsTheWordsAway_andWhatTheyCouldUndoIsDone() {
        open()
        var gone = 0
        say { places.post("Dismissed 1 Across", Place.Room("g"), gone = { gone += 1 }) {} }
        compose.onNode(hasText("Dismissed 1 Across")).performTouchInput { swipe(center, center + Offset(60f, 0f), durationMillis = 400) }
        compose.waitForIdle()
        assertEquals("a short way is no throw", 0, gone)
        compose.onNode(hasText("Dismissed 1 Across")).performTouchInput { swipe(center, center + Offset(240f, 0f), durationMillis = 120) }
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(1))
        compose.waitForIdle()
        assertEquals(1, gone)
        clue().assertIsDisplayed()
    }

    @Test
    fun whatTheRoomSaidIsThereForWhoeverComesBackInTime() {
        open()
        var undone = 0
        say { places.post("Dismissed 1 Across", Place.Room("g")) { undone += 1 } }
        open()
        compose.onNode(hasText(Copy.asking.dismiss.undo)).performClick()
        compose.waitForIdle()
        assertEquals(1, undone)
    }

    @Test
    fun anInviteThatWaitsIsSaidInTheBar_withTheWayThere() {
        open()
        var joined = 0
        say { places.lead(Copy.join.held, Copy.join.title, Place.HeldInvite, 10_000) { joined += 1 } }
        compose.onNode(hasText(Copy.join.held)).assertIsDisplayed()
        key("Q")
        compose.onNode(hasContentDescription("${Copy.join.title}. ${Copy.join.held}")).performClick()
        compose.waitForIdle()
        assertEquals(1, joined)
    }

    @Test
    fun aJoinInThatFailedSaysWhyOnTheButton() {
        open(role = crossy.protocol.Role.SPECTATOR)
        say { notices.post(RoomNotice.joinInFailed(ArrivalFailure.offline)) }
        val said = compose.onNode(hasText(Copy.common.errors.network)).assertIsDisplayed().getBoundsInRoot()
        assertTrue("$said under the clue", said.top > clue().getBoundsInRoot().bottom)
    }

    @Test
    fun aFinishedRoomHasNoClueBar_andSaysItUnderItsOwnBar() {
        open(status = GameStatus.COMPLETED)
        say { notices.post(RoomNotice.SHARE_CARD_FAILED) }
        val said = compose.onNode(hasText(Copy.share.card.failed)).assertIsDisplayed().getBoundsInRoot()
        assertTrue("$said", said.top < 120.dp)
    }
}
