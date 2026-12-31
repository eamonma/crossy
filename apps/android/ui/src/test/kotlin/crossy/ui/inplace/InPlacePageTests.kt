// The pages themselves while they say something in place: nothing on them moves for a message or for its going, each
// thing that was pressed says it where it is, and what nothing was pressed for is said in the heading. The twin of iOS
// InPlacePageTests.

package crossy.ui.inplace

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.unit.height
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.CrewLink
import crossy.protocol.CrewPage
import crossy.protocol.CrewPuzzleSolved
import crossy.protocol.CrewSolve
import crossy.protocol.Direction
import crossy.protocol.GameSummary
import crossy.protocol.Role
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.RoomsListScreen
import crossy.ui.asks.AskDismissals
import crossy.ui.asks.AskHomeModel
import crossy.ui.asks.AskHomeStandIn
import crossy.ui.asks.AskSample.ask
import crossy.ui.asks.AskSample.room
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.crews.CrewPageScreen
import crossy.ui.crews.CrewsAnswer
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsOnRooms
import crossy.ui.crews.CrewsScreen
import crossy.ui.crews.CrewsStandIn
import crossy.ui.crews.Sample
import crossy.ui.crews.offline
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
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

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h2400dp-mdpi")
class InPlacePageTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val server = CrewsStandIn()
    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var crews: CrewsModel
    private lateinit var asks: AskHomeModel
    private val heard = ArrayList<String>()
    private val places get() = crews.places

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

    private fun show(fontScale: Float, before: () -> Unit = {}, content: @Composable () -> Unit) {
        scenario?.close()
        crews = CrewsModel(server, scope)
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { activity ->
            crews.stand(CrewsScreen.Home)
            crews.account("priya", listOf("crews"))
            crews.inFront(true)
            before()
            activity.setContent {
                CompositionLocalProvider(LocalDensity provides Density(1f, fontScale)) { CrossyTheme(GridGround.STUDIO) { content() } }
            }
        }
        compose.waitForIdle()
    }

    private val long = "Wilhelmina Fitzwilliam-Oyelaran’s Thursday Night Crossword Club"

    /** The last room has no note, so where it is says whether anything above it moved. */
    private fun home(fontScale: Float = 1f, invited: Int = 0) {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew("sun"), Sample.crew("long", long), Sample.crew("late", "Late Shift"), Sample.crew("duo", "Duo")))
        server.list = Sample.list(waiting = listOf("p1", "p2", "p3").take(invited).map { Sample.waiting(Sample.puzzle(it, Sample.brief(it, name = "Tea for Two"))) })
        val one = ask(36, Direction.DOWN, by = "greg", text = "Sharp turn")
        val waits = AskHomeStandIn(
            room("out", one, inRoom = false), room("in", one), room("in2", one, ask(6, Direction.ACROSS, "ana", "Ana")), room("last", one),
        )
        val rooms = listOf("in", "other", "third", "in2", "last", "end").mapIndexed { i, id -> game(id, "2026-12-2${7 - i}T10:00:00.000Z") }
        show(
            fontScale,
            before = {
                asks = AskHomeModel(waits, scope, dismissals = AskDismissals(scope, places = crews.places) { gameId, _, _ -> heard.add(gameId) })
                asks.account(isSignedIn = true)
                asks.stand(isHome = true)
                asks.inFront(true)
            },
        ) {
            RoomsListScreen(
                games = rooms, ground = GridGround.STUDIO, isLoading = false, isRefreshing = false, error = null, onOpen = {}, onRefresh = {}, onLoadMore = {},
                onJoinByCode = {}, onCreate = {}, onOpenDemo = {}, crews = CrewsOnRooms(crews, {}, { _, _ -> }, { _, _ -> }, {}), asks = asks,
            )
        }
    }

    private fun game(id: String, at: String) = GameSummary(
        gameId = id, name = "Room $id", role = Role.HOST, createdAt = at, createdBy = "me", memberCount = 1,
        puzzle = GameSummary.PuzzleRef("p", 3, 3, "Mini $id", listOf("..#", "...", "#..")),
    )

    private fun act(block: () -> Unit) {
        scenario!!.onActivity { block() }
        compose.waitForIdle()
    }

    private fun top(text: String) = compose.onNodeWithText(text, useUnmergedTree = true).getUnclippedBoundsInRoot().top

    private fun later(millis: Long) {
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(millis))
        compose.waitForIdle()
    }

    // MARK: Rooms

    @Test
    fun nothingOnRoomsMovesForAMessageOrItsGoing() {
        for (scale in listOf(1f, 2f)) {
            home(scale)
            val was = top("Room end")
            act {
                for (note in asks.rooms) asks.dismiss(note)
                crews.leave(Sample.crew("long", long), link = null)
            }
            assertEquals(5, places.said.size)
            assertEquals("at $scale", was, top("Room end"))
            later(8_100)
            assertTrue(places.said.isEmpty())
            assertEquals("what they had stays until the page is moved, at $scale", was, top("Room end"))
            act { places.pageMoved() }
            assertTrue(top("Room end") < was)
        }
    }

    @Test
    fun nothingMovesForAnInvitationPutOff_orForWhyOneFailed() {
        for (count in listOf(1, 3)) {
            home(invited = count)
            val was = top("Room end")
            act { scope.launch { crews.join("p1") } }
            assertEquals(true, places.said[Place.Invitation("p1")]?.isFailure)
            assertEquals(was, top("Room end"))
            server.list = Sample.list(waiting = listOf("p2", "p3").take(count - 1).map { Sample.waiting(Sample.puzzle(it, Sample.brief(it, name = "Tea for Two"))) })
            act { scope.launch { crews.notNow("p1") } }
            compose.onNodeWithText(Copy.crews.said.passed).assertIsDisplayed()
            assertEquals(was, top("Room end"))
        }
    }

    @Test
    fun eachNoteHasItsOwnUndo_theSizeOfItsWords_andAFingerHigh() {
        home()
        act { for (note in asks.rooms) asks.dismiss(note) }
        val undo = compose.onAllNodesWithText(Copy.asking.dismiss.undo)
        assertEquals(4, undo.fetchSemanticsNodes().size)
        val words = compose.onAllNodesWithText(Copy.asking.dismiss.done(label = "36 Down"), useUnmergedTree = true)[0]
        val press = undo[0]
        assertTrue(press.getUnclippedBoundsInRoot().height >= 48.dp)
        val letters = compose.onAllNodesWithText(Copy.asking.dismiss.undo, useUnmergedTree = true)[0]
        assertEquals(words.getUnclippedBoundsInRoot().height, letters.getUnclippedBoundsInRoot().height)
        press.performClick()
        compose.waitForIdle()
        assertEquals(3, places.said.size)
        assertEquals(emptyList<String>(), heard)
    }

    @Test
    fun aMessageThrownToTheSideIsOver_andTheServerHears() {
        home()
        act { asks.dismiss(asks.rooms.first { it.face.gameId == "in" }) }
        compose.onNodeWithText(Copy.asking.dismiss.done(label = "36 Down")).performTouchInput { swipe(center, center + Offset(260f, 0f), durationMillis = 120) }
        later(1_000)
        assertEquals(listOf("in"), heard)
        assertTrue(places.isKept(Place.Note("in")))
    }

    @Test
    fun aMessageHasDismissForAScreenReader() {
        home()
        act { asks.dismiss(asks.rooms.first { it.face.gameId == "in" }) }
        compose.onNode(androidx.compose.ui.test.SemanticsMatcher.keyIsDefined(SemanticsActions.Dismiss)).performSemanticsAction(SemanticsActions.Dismiss)
        compose.waitForIdle()
        assertEquals(listOf("in"), heard)
    }

    @Test
    fun aCrewThatIsLeft_isSaidOnItsPicture_andUndoBringsThePictureBack() {
        home()
        act { crews.leave(Sample.crew("late", "Late Shift"), link = null) }
        val said = compose.onNodeWithText(Copy.crews.said.left(crew = "Late Shift")).assertIsDisplayed().getUnclippedBoundsInRoot()
        // The third of a row of three.
        assertTrue("$said", said.left > 274.dp && said.right <= 411.dp)
        compose.onNodeWithText(Copy.crews.said.undo).performClick()
        compose.waitForIdle()
        compose.onNode(hasContentDescription(Copy.crews.openCrew(crew = "Late Shift"))).assertIsDisplayed()
        assertEquals(emptyList<String>(), server.calls("leave"))
    }

    // MARK: The heading

    @Test
    fun whatHasNoPlaceIsSaidWhereTheTitleIs() {
        home()
        val title = top(Copy.shell.nav.rooms)
        val was = top("Room end")
        act { crews.say(Copy.crews.error.withdrawn, isFailure = true) }
        val said = compose.onNodeWithText(Copy.crews.error.withdrawn).assertIsDisplayed().getUnclippedBoundsInRoot()
        assertTrue("$said by $title", said.top >= title && said.bottom <= title + 60.dp)
        assertEquals(was, top("Room end"))
        later(5_100)
        compose.onNodeWithText(Copy.crews.error.withdrawn).assertDoesNotExist()
    }

    @Test
    @Config(qualifiers = "w411dp-h700dp-mdpi")
    fun withTheTitleScrolledAway_itComesDownOnPaper() {
        home()
        compose.onNode(hasScrollAction() and androidx.compose.ui.test.SemanticsMatcher.keyIsDefined(SemanticsActions.ScrollToIndex)).performTouchInput { swipe(center, center - Offset(0f, 300f)) }
        compose.waitForIdle()
        act { crews.say(Copy.crews.error.withdrawn, isFailure = true) }
        val said = compose.onNodeWithText(Copy.crews.error.withdrawn).assertIsDisplayed().getUnclippedBoundsInRoot()
        assertTrue("$said", said.top in 0.dp..40.dp)
    }

    // MARK: A crew's page

    @Test
    fun aPuzzleTakenOutSaysSoInItsRow_andNothingUnderItMoves() {
        val solved = listOf("g1" to "Loose Change", "g2" to "Small Hours").map { (id, title) ->
            CrewPuzzleSolved(Sample.face(id, title), CrewSolve(60.0, listOf("maya"), 0), "2026-12-22T19:41:00.000Z", open = true, canRemovePuzzle = true)
        }
        val crew = Sample.crew(lastSolvedAt = "2026-12-22T19:41:00.000Z")
        server.crewList = CrewsAnswer.Got(listOf(crew))
        server.page = CrewsAnswer.Got(CrewPage(crew, CrewLink("https://crossy.party/crew/a"), solved, null))
        show(1f) { CrewPageScreen("sun", crews, {}, { _, _ -> }, {}, {}, {}, {}) }
        compose.onNodeWithText(Copy.crews.page.together.list).performScrollTo().performClick()
        compose.waitForIdle()
        // The row over the list has a cover for the puzzle too, which says all it has as one.
        fun top() = compose.onNodeWithText("Small Hours").getUnclippedBoundsInRoot().top
        val was = top()
        server.page = CrewsAnswer.Got(CrewPage(crew, CrewLink("https://crossy.party/crew/a"), solved.drop(1), null))
        compose.onNode(hasContentDescription(Copy.crews.page.removePuzzleNamed(puzzle = "Loose Change"))).performScrollTo().performClick()
        compose.onNodeWithText(Copy.crews.page.removePuzzle).performClick()
        compose.onNodeWithText(Copy.crews.confirm.removePuzzle.yes).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.said.puzzleRemoved(puzzle = "Loose Change")).assertIsDisplayed()
        assertEquals(was, top())
        later(3_100)
        assertEquals(was, top())
    }

    @Test
    fun aPuzzleThatCouldNotBeJoinedSaysWhyOnItsOwnButton() {
        val crew = Sample.crew(on = listOf(Sample.on()))
        server.crewList = CrewsAnswer.Got(listOf(crew))
        server.page = CrewsAnswer.Got(CrewPage(crew, CrewLink("https://crossy.party/crew/a"), emptyList(), null))
        server.started = offline
        show(1f) { CrewPageScreen("sun", crews, {}, { _, _ -> }, {}, {}, {}, {}) }
        val button = compose.onNodeWithText(Copy.crews.page.joinPuzzle).getUnclippedBoundsInRoot()
        compose.onNodeWithText(Copy.crews.page.joinPuzzle).performClick()
        compose.waitForIdle()
        val said = compose.onNodeWithText(Copy.common.errors.network).assertIsDisplayed().getUnclippedBoundsInRoot()
        assertTrue("$said on $button", said.top >= button.top && said.bottom <= button.bottom)
        later(5_100)
        compose.onNodeWithText(Copy.crews.page.joinPuzzle).assertIsDisplayed()
    }
}
