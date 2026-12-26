// A crew's room through the real RoomScreen, at its two ends: it opens with a place round the board for
// each of the crew and grows on the first touch, and its finish offers its people the next thing. Who is
// offered what is FinishOfferModelTests'; these pin the wiring. Robolectric drives Compose on the JVM.

package crossy.ui.crews

import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.Theme
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.EndgameKeystroke
import crossy.protocol.GameStatus
import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.protocol.PicksResponse
import crossy.protocol.Role
import crossy.protocol.RouteResult
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.protocol.WirePersonality
import crossy.protocol.WireSentence
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.EndgameHost
import crossy.ui.GridGround
import crossy.ui.RoomScreen
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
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

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h914dp-420dpi")
class CrewRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val server = CrewsStandIn()
    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var model: CrewsModel
    private val nexts = ArrayList<NextGame>()
    private val crewsOpened = ArrayList<String>()

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        Settings.Global.putFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
        scope.cancel()
    }

    private fun show(fontScale: Float = 1f, content: @Composable () -> Unit) {
        model = CrewsModel(server, scope)
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { activity ->
            model.stand(CrewsScreen.Room("g"))
            model.account("maya", listOf("crews"))
            model.inFront(true)
            activity.setContent {
                CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale)) {
                    CrossyTheme(GridGround(Theme.studio, isDark = false)) { content() }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun seat(id: String, connected: Boolean = true) =
        Participant(id, id.replaceFirstChar { it.uppercaseChar() }, "#000001", Role.SOLVER, connected)

    private fun store(status: GameStatus, vararg seats: Participant) = GameStore().also {
        val done = status == GameStatus.COMPLETED
        val board = Board(
            seq = 1, status = status, firstFillAt = null, completedAt = "2026-12-22T19:58:00.000Z".takeIf { done }, abandonedAt = null,
            cells = List(9) { if (done) Cell("A", "maya") else Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = seats.toList(), cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
        )
        it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("maya", Role.SOLVER), board)))
    }

    // MARK: The room as it opens

    private fun open(arrival: CrewRoomArrival?): GameStore {
        val store = store(GameStatus.ONGOING, seat("maya"))
        show { RoomScreen(store = store, puzzle = PUZZLE, roomName = "Room", crewArrival = arrival) }
        return store
    }

    private fun board(): Rect =
        compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3))).fetchSemanticsNode().boundsInRoot

    @Test
    fun aCrewsRoomOpensWithItsPeopleRoundTheBoard_andTheFirstTouchPutsItInItsPlace() {
        open(null)
        val own = board()
        scenario?.close()
        open(CrewRoomArrival(Sample.brief(), "maya", hasStarted = true))
        // A board of three squares has room for its people at its own size, and stands in the middle.
        assertNotEquals(own, board())
        // The touch lands as well: the square under it is the cursor's.
        compose.onNodeWithContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)).performTouchInput { click(center) }
        compose.waitForIdle()
        assertEquals(own, board())
        compose.onNode(androidx.compose.ui.test.hasStateDescription(crossy.ui.gridCursorDescription(2, 2, null, isAcross = true))).assertExists()
    }

    @Test
    fun aKeyGrowsTheRoom_andItsLetterIsWritten() {
        open(null)
        val own = board()
        scenario?.close()
        val store = open(CrewRoomArrival(Sample.brief(), "maya", hasStarted = true))
        compose.onNodeWithContentDescription("Q").performClick()
        compose.waitForIdle()
        assertEquals("Q", store.render.value.renderValue(0))
        assertEquals(own, board())
    }

    @Test
    fun whoeverJoinsAGame_hasTheBoardSoon_withNoTouch() {
        open(null)
        val own = board()
        scenario?.close()
        open(CrewRoomArrival(Sample.brief(), "maya", hasStarted = false))
        compose.mainClock.advanceTimeBy(2_000)
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(2))
        compose.waitForIdle()
        assertEquals(own, board())
    }

    // MARK: The finish

    private fun finish(vararg seats: String, fontScale: Float = 1f, endgame: EndgameHost = EndgameHost(keystrokes = { RouteResult.Absent }, picks = { RouteResult.Absent })) {
        val store = store(GameStatus.COMPLETED, *seats.map { seat(it) }.toTypedArray())
        show(fontScale) {
            RoomScreen(
                store = store, puzzle = PUZZLE, roomName = "Room",
                endgame = endgame,
                crewFinish = androidx.compose.runtime.remember {
                    CrewFinishRoom(model, "g", crew = null, onNext = { nexts += it }, onCrew = { crewsOpened += it })
                },
            )
        }
    }

    @Test
    fun aFinishOffersACrewOfItsPeople_whichIsNamedAndMadeOnItsOwnSheet() {
        finish("maya", "wes", "dot")
        compose.onNodeWithText(Copy.crews.finish.title(names = "Wes and Dot")).assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.finish.keep).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.finish.name.body).performScrollTo().assertIsDisplayed()
        compose.onNodeWithContentDescription(Copy.crews.finish.name.leaveOut(name = "Dot")).performClick()
        compose.waitForIdle()
        server.made = CrewsAnswer.Got(Sample.crew("new"))
        compose.onAllNodesWithText(Copy.crews.finish.keep).onLast().performClick()
        compose.waitForIdle()
        assertEquals(listOf("make wes"), server.calls("make"))
        assertEquals(listOf("new"), crewsOpened)
    }

    @Test
    fun withEveryoneLeftOut_noCrewIsMade() {
        val room = FinishedRoom("g", "", listOf("maya", "wes").map { NextGame.Person(it, it, null, 0, Role.SOLVER) }, null)
        show { MakeCrewForm(androidx.compose.runtime.remember { MakeCrewModel(room, model) }) {} }
        val make = compose.onAllNodesWithText(Copy.crews.finish.keep).onLast()
        make.assertIsEnabled()
        compose.onNodeWithText("wes").performScrollTo().performClick()
        compose.waitForIdle()
        make.assertIsNotEnabled()
        compose.onNodeWithContentDescription(Copy.crews.finish.name.bringBack(name = "wes")).assertExists()
    }

    @Test
    fun aFinishWithACrewLeadsToItsNextPuzzle() {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew("duo", "Duo", listOf(Sample.maya, Sample.theo))))
        finish("maya", "theo")
        compose.onNodeWithText(Copy.crews.finish.againWith(crew = "Duo")).assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.finish.next).performClick()
        assertEquals(listOf(NextGame("duo")), nexts)
    }

    @Test
    fun anOfferPutAwayGivesTheRecordItsRoomBack() {
        finish("maya", "wes")
        compose.onNodeWithContentDescription(Copy.crews.finish.close).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.finish.title(names = "Wes")).assertDoesNotExist()
    }

    /** What everyone was like, the play's controls and the offer share the space under a small phone's board
     *  (design/post-game/PERSONALITIES.md). */
    @Test
    @Config(qualifiers = "w360dp-h616dp-mdpi")
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun onASmallPhoneTheOfferAndWhatEveryoneWasLikeBothStand() {
        Settings.Global.putFloat(ApplicationProvider.getApplicationContext<android.app.Application>().contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        val key = WireSentence("wanderer.name", emptyMap())
        val line = WireSentence("wanderer.lineAll", emptyMap())
        val events = List(9) { EndgameKeystroke(it, if (it < 5) "maya" else "wes", "A", it.toDouble(), correct = true, first = true) }
        finish(
            "maya", "wes", "dot",
            endgame = EndgameHost(
                keystrokes = { RouteResult.Ok(KeystrokesResponse(8.0, events, emptyList())) },
                picks = { RouteResult.Ok(PicksResponse(emptyList(), null, listOf("maya", "wes").map { WirePersonality(it, "wanderer", key, line) })) },
            ),
        )
        val said = Copy.personality.yoursAnyTime(personality = Copy.personality.wanderer.name)
        val words = compose.onNode(hasContentDescription(said, substring = true)).assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        val play = compose.onNodeWithContentDescription(Copy.endgame.play.start).assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        val title = compose.onNodeWithText(Copy.crews.finish.title(names = "Wes and Dot")).assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        val keep = compose.onNodeWithText(Copy.crews.finish.keep).assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        assertTrue("$words, $play, $title, $keep", words.bottom <= play.top && play.bottom <= title.top && keep.bottom <= 616 - 56)
    }

    /** The offer may take the bay at the largest text, and never the board. */
    @Test
    fun atTheLargestText_theOfferStaysOffTheBoard() {
        finish("maya", "wes", "dot", fontScale = 2f)
        val offer = compose.onNodeWithContentDescription(Copy.crews.finish.close).fetchSemanticsNode().boundsInRoot
        val board = compose.onAllNodes(hasContentDescription("3", substring = true)).onFirst().fetchSemanticsNode().boundsInRoot
        assertTrue("$offer under $board", offer.top >= board.bottom)
        compose.onNodeWithText(Copy.crews.finish.pick).performScrollTo().assertIsDisplayed()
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
