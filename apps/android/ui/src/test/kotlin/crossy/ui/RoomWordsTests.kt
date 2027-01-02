// What stands where the letters were, for somebody with none (RoomWords.kt; EXPERIENCE.md, Watching): that they are
// watching, with the way in, or that the room has ended. In the room, whose layout says where the letters are.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.inplace.Places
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
import crossy.protocol.Role as Seat

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w360dp-h616dp-mdpi")
class RoomWordsTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private val scope = CoroutineScope(Dispatchers.Main)
    private val notices = RoomNoticeModel(Places(scope), "g")
    private var joined = 0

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

    @Test
    fun whoeverWatchesReadsThatTheyDo_andCanJoinIn() {
        open(Seat.SPECTATOR)
        key().assertDoesNotExist()
        val words = place(Copy.room.spectator.status)
        val join = place(Copy.room.spectator.joinIn)
        assertTrue("under the board, and the way in under the words", board().bottom <= words.top && words.bottom <= join.top)
        compose.onNodeWithText(Copy.room.spectator.joinIn).performClick()
        assertEquals(1, joined)
        compose.runOnIdle { store.receive(welcome(Seat.SOLVER)) }
        key().assertExists()
        compose.onNodeWithText(Copy.room.spectator.status).assertDoesNotExist()
    }

    /** A screen reader presses what says that it can be. */
    @Test
    fun theWayInIsAButtonToAScreenReader() {
        open(Seat.SPECTATOR)
        compose.onNode(hasText(Copy.room.spectator.joinIn) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)).performSemanticsAction(SemanticsActions.OnClick)
        assertEquals(1, joined)
    }

    /** What became of the press is said where it was made. */
    @Test
    fun whyNobodyCouldJoinIsSaidAtTheButton() {
        open(Seat.SPECTATOR)
        val why = RoomNotice.joinInFailed(ArrivalFailure.offline)
        compose.runOnIdle { notices.post(why) }
        val said = place(why.text)
        assertTrue("$said", said.top >= place(Copy.room.spectator.status).bottom)
    }

    @Test
    fun aRoomThatEndedSaysSo_andHasNoKeysAndNoWayIn() {
        for (seat in listOf(Seat.SOLVER, Seat.SPECTATOR)) {
            open(seat, GameStatus.ABANDONED)
            key().assertDoesNotExist()
            assertTrue(board().bottom <= place(Copy.room.ended).top)
            compose.onNodeWithText(Copy.room.spectator.joinIn).assertDoesNotExist()
            scenario?.close()
        }
    }

    /** All of it is on the smallest phone at twice the text. */
    @Test
    fun theWordsAreWholeAtTwiceTheText() {
        open(Seat.SPECTATOR, fontScale = 2f)
        for (words in listOf(Copy.room.spectator.status, Copy.room.spectator.joinIn)) assertTrue(words, place(words).let { it.left >= 0f && it.right <= 360f && it.bottom <= 616f && it.height > 20f })
        scenario?.close()
        open(Seat.SOLVER, GameStatus.ABANDONED, fontScale = 2f)
        assertTrue(place(Copy.room.ended).let { it.left >= 0f && it.right <= 360f && it.bottom <= 616f })
    }

    private fun place(text: String): Rect = compose.onNodeWithText(text, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot

    private fun board(): Rect = compose.onNodeWithContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)).fetchSemanticsNode().boundsInRoot

    private fun key() = compose.onNode(hasContentDescription("Q") and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))

    private fun welcome(seat: Seat, status: GameStatus = GameStatus.ONGOING) = ServerMessage.Welcome(
        WelcomeMessage(
            1, WelcomeMessage.SelfIdentity("ann", seat),
            Board(
                seq = 1, status = status, firstFillAt = null, completedAt = null, abandonedAt = "2026-12-22T19:58:00.000Z".takeIf { status == GameStatus.ABANDONED },
                cells = List(9) { Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
                participants = listOf(Participant("ann", "Ann", RoomColour.wire(0), seat, connected = true), Participant("bo", "Bo", RoomColour.wire(5), Seat.HOST, connected = true)),
                cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
            ),
        ),
    )

    private fun open(seat: Seat, status: GameStatus = GameStatus.ONGOING, fontScale: Float = 1f) {
        store = GameStore().also { it.receive(welcome(seat, status)) }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalDensity provides Density(1f, fontScale)) {
                    CrossyTheme(GridGround.STUDIO) { RoomScreen(store, PUZZLE, "Room", notices = remember { notices }, onJoinIn = { joined++ }) }
                }
            }
        }
        compose.waitForIdle()
    }

    private companion object {
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = List(3) { Clue(listOf(1, 4, 5)[it], "Across", listOf(it * 3, it * 3 + 1, it * 3 + 2)) },
                down = List(3) { Clue(it + 1, "Down", listOf(it, it + 3, it + 6)) },
            ),
        )
    }
}
