// A waiting room as it is read and pressed, and the turn into the game. What each line says is SlopModelsTests',
// how the room is asked for SlopRoomModelTests'. Animations are off here, so there is no foil and no snake: the
// card and the game have tests of their own.

package crossy.ui.slop

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.Theme
import crossy.protocol.APIErrorCode
import crossy.protocol.SlopState
import crossy.protocol.SlopWait
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.GridSelection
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
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h914dp-420dpi")
class SlopWaitScreenTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val server = SlopStandIn()
    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val went = ArrayList<String>()
    private var start: GridSelection? = null

    /** What fetching the finished game answers: null for the game. */
    private var loads: String? = null

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        android.provider.Settings.Global.putFloat(
            context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 0f,
        )
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
        scope.cancel()
    }

    private fun show(wait: SlopWait, you: String = "mara"): SlopRoomModel {
        server.waits(wait)
        val model = SlopRoomModel("w1", you, server, SlopLately(SlopShelf.InMemory()), scope)
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { activity ->
            activity.setContent {
                CrossyTheme(GridGround(Theme.studio, isDark = false)) {
                    SlopWaitScreen(
                        model, onLeave = { went += "leave" }, onGone = { went += "gone" }, onShare = { went += "share $it" },
                        load = { id -> loads.also { went += "load $id" } },
                        onRoom = { id, at ->
                            went += "room $id"
                            start = at
                        },
                    )
                }
            }
        }
        compose.waitForIdle()
        return model
    }

    private fun text(words: String) = compose.onNodeWithText(words)
    private fun openMenu() = compose.onNodeWithContentDescription(Copy.slop.wait.more).performClick().also { compose.waitForIdle() }
    /** The model's own work is on the main looper, which only an idle wait runs. */
    private fun until(what: () -> Boolean) = compose.waitUntil(5_000) { compose.waitForIdle(); what() }

    @Test
    fun theLineTheWordsAndWhoIsHere_areThere_andTheLinkIsShared() {
        show(SlopMade.wait(SlopState.WORDS))
        text(Copy.slop.line.finding).assertIsDisplayed()
        text("“a pigeon’s five year plan”").assertIsDisplayed()
        text(Copy.crews.you).assertIsDisplayed()
        text("Ivo").assertIsDisplayed()
        text(Copy.slop.wait.share).performClick()
        assertEquals(listOf("share https://crossy.party/slop/${SlopMade.token.value}"), went)
    }

    @Test
    fun onlyWhoeverAsked_hasAMenu() {
        show(SlopMade.wait(SlopState.WORDS), you = "ivo")
        compose.onNodeWithContentDescription(Copy.slop.wait.more).assertDoesNotExist()
        compose.onNodeWithContentDescription(Copy.slop.wait.leave).performClick()
        assertEquals(listOf("leave"), went)
    }

    @Test
    fun stoppingAsksFirst_andKeepingThePuzzleStopsNothing() {
        server.stopped = SlopAnswer.Got(SlopMade.wait(SlopState.STOPPED))
        show(SlopMade.wait(SlopState.WORDS))
        openMenu()
        text(Copy.slop.wait.stop).performClick()
        text(Copy.slop.wait.keepPuzzle).performClick()
        assertTrue("stop" !in server.calls)
        openMenu()
        text(Copy.slop.wait.stop).performClick()
        text(Copy.slop.card.title).assertIsDisplayed()
        server.waits(SlopMade.wait(SlopState.STOPPED))
        text(Copy.slop.wait.stop).performClick()
        until { "stop" in server.calls }
        compose.waitForIdle()
        text(Copy.slop.over.stoppedYou).assertIsDisplayed()
        text(Copy.slop.wait.sameWords).assertIsDisplayed()
        text(Copy.slop.wait.share).assertDoesNotExist()
    }

    @Test
    fun whoSeesTheWords_isASwitchInTheMenu() {
        show(SlopMade.wait(SlopState.WORDS))
        openMenu()
        text(Copy.slop.ask.show).performClick()
        until { server.calls.any { it == "keep true a1" } }
    }

    @Test
    fun otherWords_startFromTheseAndSayWhatTheyStop() {
        server.stopped = SlopAnswer.Got(SlopMade.wait(SlopState.STOPPED))
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED, id = "a2"))
        show(SlopMade.wait(SlopState.WORDS))
        openMenu()
        text(Copy.slop.wait.change).performClick()
        compose.waitForIdle()
        text(Copy.slop.wait.changeNote).assertIsDisplayed()
        compose.onNode(hasSetTextAction() and hasText("a pigeon's five year plan")).performTextReplacement("a heron's disco")
        text(Copy.slop.ask.make).performClick()
        until { server.asked.isNotEmpty() }
        assertEquals("a heron's disco", server.asked.single().words)
        assertTrue(server.calls.indexOf("stop") < server.calls.indexOf("ask w1"))
        compose.waitForIdle()
        text(Copy.slop.wait.changeNote).assertDoesNotExist()
    }

    @Test
    fun aPressOnASquare_picksIt_andABlackOneIsNoSquare_INV6() {
        show(SlopMade.settled())
        text(Copy.slop.wait.pick).assertIsDisplayed()
        val board = compose.onNodeWithContentDescription(Copy.slop.say.board(cols = 9, rows = 9))
        val square = board.fetchSemanticsNode().size.width / 9f
        board.performTouchInput { click(androidx.compose.ui.geometry.Offset(square * 4.5f, square * 0.5f)) }
        compose.waitForIdle()
        assertTrue(server.calls.none { it.startsWith("start") })
        board.performTouchInput { click(androidx.compose.ui.geometry.Offset(square * 2.5f, square * 1.5f)) }
        until { "start 11" in server.calls }
        // A pattern and its numbers are all there is to know: nothing on the screen has a letter to say.
        compose.waitForIdle()
        assertEquals(null, board.fetchSemanticsNode().config.getOrNull(SemanticsProperties.Text))
    }

    @Test
    fun withTalkBack_theBoardMovesClueByClue() {
        show(SlopMade.settled())
        val board = compose.onNodeWithContentDescription(Copy.slop.say.board(cols = 9, rows = 9))
        board.performSemanticsAction(SemanticsActions.SetProgress) { it(1f) }
        until { "start 0" in server.calls }
        compose.waitForIdle()
        assertEquals(Copy.slop.wait.starting(number = 1, direction = "across"), board.fetchSemanticsNode().config[SemanticsProperties.StateDescription])
        board.performSemanticsAction(SemanticsActions.SetProgress) { it(2f) }
        until { "start 1" in server.calls }
    }

    @Test
    fun theFinishedPuzzle_isFetchedFirst_andOpensOnTheSquarePicked_PROTOCOL12e() {
        val model = show(SlopMade.settled())
        model.pick(11)
        server.waits(SlopMade.settled(SlopState.READY, gameId = "g1").let { w -> w.copy(people = w.people.map { it.copy(start = 11.takeIf { _ -> it.userId == "mara" }) }) })
        until { "room g1" in went }
        assertEquals(listOf("load g1", "room g1"), went)
        assertEquals(GridSelection(11, isAcross = true), start)
    }

    @Test
    fun aGameThatDoesNotCome_saysWhy_andCanBeAskedForAgain() {
        loads = "Couldn't load the game."
        show(SlopMade.settled())
        server.waits(SlopMade.settled(SlopState.READY, gameId = "g1"))
        until { "load g1" in went }
        compose.waitForIdle()
        text("Couldn't load the game.").assertIsDisplayed()
        loads = null
        text(Copy.slop.wait.retry).performClick()
        until { "room g1" in went }
    }

    @Test
    fun aWaitThatIsAGameAlready_leadsStraightIn() {
        show(SlopMade.settled(SlopState.READY, gameId = "g1"))
        until { "room g1" in went }
    }

    @Test
    fun aRoomThatIsNotThere_leadsBack() {
        server.room = SlopAnswer.Failed(SlopFailure(APIErrorCode.SLOP_NOT_FOUND))
        val model = SlopRoomModel("w1", "mara", server, SlopLately(SlopShelf.InMemory()), scope)
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { it.setContent { CrossyTheme(GridGround(Theme.studio, isDark = false)) { SlopWaitScreen(model, {}, { went += "gone" }, {}, { null }, { _, _ -> }) } } }
        until { went == listOf("gone") }
    }

    @Test
    fun withNoNetworkAtFirst_itSaysSo_andTriesAgain() {
        val model = SlopRoomModel("w1", "mara", server, SlopLately(SlopShelf.InMemory()), scope)
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { it.setContent { CrossyTheme(GridGround(Theme.studio, isDark = false)) { SlopWaitScreen(model, {}, {}, {}, { null }, { _, _ -> }) } } }
        compose.waitForIdle()
        text(Copy.slop.wait.failed).assertIsDisplayed()
        server.waits(SlopMade.wait())
        text(Copy.slop.wait.retry).performClick()
        until { model.state == SlopRoomModel.State.Open }
    }
}
