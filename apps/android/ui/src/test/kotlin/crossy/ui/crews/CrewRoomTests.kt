// A crew's room through the real RoomScreen, as it ends: its finish offers its people the next thing. Who is
// offered what is FinishOfferModelTests'; these pin the wiring. Robolectric drives Compose on the JVM. How a
// room opens is AroundRoomTests'.

package crossy.ui.crews

import crossy.protocol.RoomCrew
import crossy.protocol.PuzzleIn
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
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
import crossy.protocol.GameEnding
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
import kotlinx.coroutines.CompletableDeferred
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

    private fun store(status: GameStatus, vararg seats: Participant) = GameStore().also { it.receive(welcome(status, *seats)) }

    private fun welcome(status: GameStatus, vararg seats: Participant): ServerMessage {
        val done = status == GameStatus.COMPLETED
        val board = Board(
            seq = 1, status = status, firstFillAt = null, completedAt = "2026-12-22T19:58:00.000Z".takeIf { done }, abandonedAt = null,
            cells = List(9) { if (done) Cell("A", "maya") else Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = seats.toList(), cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
        )
        return ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("maya", Role.SOLVER), board))
    }

    // MARK: The finish

    private fun finish(vararg seats: String, fontScale: Float = 1f, endgame: EndgameHost = EndgameHost(keystrokes = { RouteResult.Absent }, picks = { RouteResult.Absent })) {
        finish(store(GameStatus.COMPLETED, *seats.map { seat(it) }.toTypedArray()), fontScale, endgame)
    }

    private fun finish(store: GameStore, fontScale: Float = 1f, endgame: EndgameHost = EndgameHost(keystrokes = { RouteResult.Absent }, picks = { RouteResult.Absent })) {
        show(fontScale) {
            RoomScreen(
                store = store, puzzle = PUZZLE, roomName = "Room", me = "maya",
                endgame = endgame,
                crewFinish = androidx.compose.runtime.remember {
                    CrewFinishRoom(model, "g", "Tuesday Mini", CrewRoom(), onNext = { nexts += it }, onCrew = { crewsOpened += it })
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
        val room = FinishedRoom("g", "", "Tuesday Mini", listOf("maya", "wes").map { NextGame.Person(it, it, null, 0, Role.SOLVER) }, CrewRoom())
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

    /** The puzzle comes before the next one, and one button on the page is filled. Only a button adds a puzzle, since
     *  people who were not there will see who solved what. */
    @Test
    fun aSharedCrewIsAskedAboutThePuzzleFirst_andUndoStandsWhereTheButtonStood_PROTOCOL12d() {
        val sun = Sample.crew("sun", "Sunday crew")
        server.crewList = CrewsAnswer.Got(listOf(sun))
        server.made = CrewsAnswer.Got(sun)
        server.puzzleIn = PuzzleIn.InCrew(RoomCrew(sun.brief, canRemovePuzzle = true))
        finish("maya", "theo", "dot")
        val words = Copy.crews.finish.puzzle
        val question = compose.onNodeWithText(words.title(puzzle = "Tuesday Mini", crew = "Sunday crew")).assertIsDisplayed()
        compose.onNodeWithText(words.body(names = "Priya Raman")).assertIsDisplayed()
        assertTrue(question.fetchSemanticsNode().positionInRoot.y < compose.onNodeWithText(Copy.crews.finish.next).fetchSemanticsNode().positionInRoot.y)
        question.performClick()
        compose.waitForIdle()
        assertEquals(emptyList<String>(), server.calls("add"))
        compose.onNodeWithText(words.add(crew = "Sunday crew")).performScrollTo().performClick()
        compose.waitForIdle()
        assertEquals(listOf("add sun "), server.calls("add"))
        compose.onNodeWithText(words.joined(puzzle = "Tuesday Mini", crew = "Sunday crew")).assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.said.undo).performScrollTo().performClick()
        compose.waitForIdle()
        assertEquals(listOf("takeOut g sun"), server.calls("takeOut"))
        question.assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.said.puzzleRemoved(puzzle = "Tuesday Mini")).assertIsDisplayed()
    }

    /** Somebody has sent the next puzzle already. Its row is the page's, and no offer of another stands beside it. */
    @Test
    fun anInvitationThatFollowsTheFinishIsTheNextThing_PROTOCOL12d() {
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.puzzle("p", from = "g"))))
        finish("maya", "wes", "dot")
        compose.waitUntil { model.rows.isNotEmpty() }
        compose.waitForIdle()
        assertEquals("p", model.placement?.card)
        compose.onNodeWithText(model.rows.getValue("p").said("maya").title).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.finish.keep).assertDoesNotExist()
    }

    /** Before the welcome an answer may leave out who is who, and then nobody is offered a crew of them. */
    @Test
    fun nothingIsOfferedOfPeopleNobodyHasNamed() {
        val people = arrayOf(seat("maya"), seat("wes"), seat("dot"))
        val store = GameStore().apply {
            seedRoster(people.map { it.copy(displayName = "", color = "") })
            seed(GameEnding.Completed("2026-12-22T19:58:00.000Z"))
        }
        finish(store)
        compose.onNodeWithText(Copy.crews.finish.keep).assertDoesNotExist()
        assertEquals(emptyList<String>(), server.calls("room"))
        compose.runOnIdle { store.receive(welcome(GameStatus.COMPLETED, *people)) }
        compose.onNodeWithText(Copy.crews.finish.title(names = "Wes and Dot")).assertIsDisplayed()
    }

    /** The server knows which crew it is of and when each came, and is asked again for whoever is new. */
    @Test
    fun theRoomIsReadAgainForWhoeverHasComeSince() {
        val store = store(GameStatus.COMPLETED, seat("maya"), seat("wes"))
        finish(store)
        assertEquals(listOf("room g"), server.calls("room"))
        compose.runOnIdle { store.receive(welcome(GameStatus.COMPLETED, seat("maya"), seat("wes"), seat("dot"))) }
        compose.onNodeWithText(Copy.crews.finish.title(names = "Wes and Dot")).assertIsDisplayed()
        assertEquals(listOf("room g", "room g"), server.calls("room"))
    }

    /** What a press came to is said on its row, and over the tabs for somebody who has left the room. */
    @Test
    fun aPressAnsweredOnceTheReaderHasLeftIsSaidWhereTheyAre() {
        val sun = Sample.crew("sun", "Sunday crew")
        val answer = CompletableDeferred<Unit>()
        server.crewList = CrewsAnswer.Got(listOf(sun))
        server.made = CrewsAnswer.Got(sun)
        server.puzzleIn = PuzzleIn.InCrew(RoomCrew(sun.brief, canRemovePuzzle = true))
        server.beforeAdded = { answer.await() }
        finish("maya", "theo", "dot")
        compose.onNodeWithText(Copy.crews.finish.puzzle.add(crew = "Sunday crew")).performScrollTo().performClick()
        compose.waitForIdle()
        scenario!!.close()
        scenario = null
        shadowOf(android.os.Looper.getMainLooper()).runToEndOfTasks()
        answer.complete(Unit)
        shadowOf(android.os.Looper.getMainLooper()).idle()
        assertEquals(Copy.crews.finish.puzzle.joined(puzzle = "Tuesday Mini", crew = "Sunday crew"), model.said())
    }

    /** Nothing stands over the timeline, however small the phone (design/post-game/ENDGAME.md section 5.10). */
    @Test
    @Config(qualifiers = "w360dp-h616dp-mdpi")
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun onASmallPhoneTheNextPuzzleFollowsWhatEveryoneWasLike() {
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
        val words = compose.onNode(hasContentDescription(said, substring = true)).assertIsDisplayed()
        val play = compose.onNodeWithContentDescription(Copy.endgame.play.start).assertIsDisplayed()
        // One page: the next puzzle comes after what everyone was like, a scroll away, and the controls stay put.
        val stood = play.fetchSemanticsNode().boundsInRoot
        compose.onNodeWithText(Copy.crews.finish.keep).performScrollTo().assertIsDisplayed().performClick()
        assertEquals(stood, play.fetchSemanticsNode().boundsInRoot)
        assertTrue(words.fetchSemanticsNode().positionInRoot.y < compose.onNodeWithText(Copy.crews.finish.title(names = "Wes and Dot")).fetchSemanticsNode().positionInRoot.y)
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.finish.name.body).assertExists()
    }

    /** The offer may take the bay at the largest text, and never the board. */
    @Test
    fun atTheLargestText_theOfferStaysOffTheBoard() {
        finish("maya", "wes", "dot", fontScale = 2f)
        val offer = compose.onNodeWithText(Copy.crews.finish.title(names = "Wes and Dot")).fetchSemanticsNode().boundsInRoot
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
