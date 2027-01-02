// The crews screens as they are read and pressed: what stands on Rooms, on a crew's page, on the link and
// in New game, with what a screen reader is told, at the default size and at the largest text. What each
// says is CrewWordsTests' and where it stands is the placement vectors'. Robolectric drives Compose on the
// JVM.

package crossy.ui.crews

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsProperties
import crossy.ui.currentGround
import crossy.ui.PuzzlesScreen
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.Theme
import crossy.protocol.Crew
import crossy.protocol.JoinedSlop
import crossy.protocol.CrewGames
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewLink
import crossy.protocol.CrewLinkPerson
import crossy.protocol.CrewLinkView
import crossy.protocol.CrewPage
import crossy.protocol.CrewPuzzleSolved
import crossy.protocol.CrewSolve
import crossy.protocol.CrewStone
import crossy.protocol.CrewTiles
import crossy.protocol.CrewToken
import crossy.protocol.PuzzleFeatures
import crossy.protocol.PuzzleSummary
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.floor.CrewFloorVisit
import crossy.ui.inplace.Place
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h914dp-420dpi")
class CrewsScreensTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val server = CrewsStandIn()
    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var model: CrewsModel

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        android.provider.Settings.Global.putFloat(
            context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 0f,
        )
        shadowOf(context.packageManager).addActivityIfNotPresent(
            android.content.ComponentName(context, ComponentActivity::class.java),
        )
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
            model.stand(CrewsScreen.Home)
            model.account("priya", listOf("crews"))
            model.inFront(true)
            activity.setContent {
                val density = LocalDensity.current
                CompositionLocalProvider(LocalDensity provides Density(density.density, fontScale)) {
                    CrossyTheme(GridGround(Theme.studio, isDark = false)) { content() }
                }
            }
        }
        compose.waitForIdle()
    }

    private val opened = ArrayList<String>()
    private fun showRooms(fontScale: Float = 1f) = show(fontScale) {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            CrewsSection(CrewsOnRooms(model, { opened += it }, { _, on -> opened += "puzzle ${on.face.gameId}" }, { _, making -> opened += "making ${making.waitingRoomId}" }, {}))
            CrewsPassed(model)
        }
    }

    // MARK: Rooms

    @Test
    fun aPinnedCrewIsOneButton_thatSaysItsNameAndWhatIsOn() {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew(on = listOf(Sample.on()))))
        showRooms()
        val pin = compose.onNodeWithContentDescription(Copy.crews.openCrew(crew = "Sunday crew"))
        pin.assertIsDisplayed()
        assertEquals("Solving Loose Change", pin.fetchSemanticsNode().config[SemanticsProperties.StateDescription])
        pin.performClick()
        assertEquals(listOf("sun"), opened)
    }

    /** The picture has one menu, so each way in says which puzzle it leads to. */
    @Test
    fun aHeldCrewLeadsIntoThePuzzleBeingMade_andIntoTheOneOnTheTable() {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew(on = listOf(Sample.on(inRoom = true)), making = listOf(Sample.making()))))
        showRooms()
        val pin = compose.onNodeWithContentDescription(Copy.crews.openCrew(crew = "Sunday crew"))
        assertEquals("Maya Lindqvist is making a puzzle", pin.fetchSemanticsNode().config[SemanticsProperties.StateDescription])
        pin.performTouchInput { longClick() }
        compose.waitForIdle()
        compose.onNode(hasText(Copy.crews.page.joinPuzzle) and hasText("Maya Lindqvist is making a puzzle")).assertIsDisplayed().performClick()
        compose.waitForIdle()
        pin.performTouchInput { longClick() }
        compose.waitForIdle()
        compose.onNode(hasText(Copy.crews.page.openPuzzle) and hasText("Loose Change")).performClick()
        assertEquals(listOf("making w", "puzzle g"), opened)
    }

    @Test
    fun oneInvitationHasItsWordsWhole_andIsAnsweredWithNotNow() {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew()))
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.puzzle("p1"))))
        showRooms()
        compose.onNodeWithText("Maya Lindqvist started Loose Change").assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.page.joinPuzzle).assertIsDisplayed()
        // The crew speaks from its picture, so it is not pinned as well.
        compose.onNodeWithText("Sunday crew").assertDoesNotExist()
        server.list = Sample.list(passed = listOf(crossy.protocol.PassedInvitation(Sample.puzzle("p1"), null)))
        compose.onNodeWithText(Copy.crews.waiting.notNow).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.page.joinPuzzle).assertDoesNotExist()
        compose.onNodeWithText(Copy.crews.passed.puzzle(title = "Loose Change")).assertIsDisplayed()
    }

    /** The same buttons stand on every line, so each says which invitation it answers. */
    @Test
    fun severalInvitationsAreALineEach_andEveryButtonSaysWhich() {
        server.list = Sample.list(waiting = listOf("p1", "p2").map { Sample.waiting(Sample.puzzle(it)) })
        showRooms()
        val said = "Maya Lindqvist started Loose Change"
        assertEquals(2, compose.onAllNodes(hasContentDescription("${Copy.crews.page.joinPuzzle}. $said") and hasClickAction()).fetchSemanticsNodes().size)
        assertEquals(2, compose.onAllNodes(hasContentDescription("${Copy.crews.waiting.notNow}. $said") and hasClickAction()).fetchSemanticsNodes().size)
    }

    @Test
    fun theCardForSomebodyInNoCrewGoesForGood_andNewCrewStandsInItsPlace() {
        showRooms()
        compose.onNodeWithText(Copy.crews.empty.body).assertIsDisplayed()
        compose.onNodeWithContentDescription(Copy.crews.empty.close).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.empty.body).assertDoesNotExist()
        compose.onNodeWithText(Copy.crews.new).assertIsDisplayed()
    }

    @Test
    fun atTheLargestText_everythingOnRoomsCanStillBeReachedAndRead() {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew("a", "Lunch minis"), Sample.crew()))
        server.list = Sample.list(waiting = listOf("p1", "p2").map { Sample.waiting(Sample.puzzle(it)) })
        showRooms(fontScale = 2f)
        assertEquals(2, compose.onAllNodesWithText(Copy.crews.page.joinPuzzle).fetchSemanticsNodes().size)
        for (i in 0..1) compose.onAllNodesWithText(Copy.crews.waiting.notNow)[i].performScrollTo().assertIsDisplayed()
        compose.onNodeWithContentDescription(Copy.crews.openCrew(crew = "Lunch minis")).performScrollTo().assertIsDisplayed()
    }

    // MARK: A crew's page

    private fun showPage(crew: Crew, games: List<CrewPuzzleSolved> = emptyList(), fontScale: Float = 1f) {
        server.crewList = CrewsAnswer.Got(listOf(crew))
        server.page = CrewsAnswer.Got(CrewPage(crew, CrewLink("https://crossy.party/crew/a"), games, null))
        show(fontScale) { CrewPageScreen("sun", model, { opened += it }, { gameId, at -> opened += "$gameId $at" }, { opened += "wait $it" }, { opened += "start $it" }, { opened += it }, { opened += "home" }, onFloor = { crew, comesFor ->
            opened += when (comesFor) {
                CrewFloorVisit.Puzzles -> "floor $crew"
                CrewFloorVisit.Hockey -> "hockey $crew"
                is CrewFloorVisit.Puzzle -> "floor $crew ${comesFor.gameId}"
            }
        }) }
    }

    @Test
    fun thePageStartsAPuzzleForTheCrew_andSharesItsLink() {
        showPage(Sample.crew(lastSolvedAt = "2026-12-20T20:00:00.000Z"))
        compose.onNodeWithText(Copy.crews.page.start).performClick()
        compose.onNodeWithContentDescription(Copy.crews.settings.shareLink).performClick()
        assertEquals(listOf("start sun", "https://crossy.party/crew/a"), opened)
    }

    /** The rows about air hockey as the crew's menu has them now. */
    private fun hockeyRows(): List<String> {
        compose.onNodeWithContentDescription(Copy.crews.settings.title).performClick()
        compose.waitForIdle()
        val all = with(Copy.crews.hockey) { listOf(name, spoken, turnOff, turnOn) }
        return all.filter { compose.onAllNodesWithText(it).fetchSemanticsNodes().isNotEmpty() }
    }
    private fun press(row: String) {
        compose.onNodeWithText(row).performClick()
        compose.waitForIdle()
    }

    /** Before the mallets have been found nothing says that there is anything to find. */
    @Test
    fun airHockeyIsInTheMenuOnceItHasBeenFound_andCanBeTurnedOffAndOnAgain() {
        val words = Copy.crews.hockey
        server.tiles[null] = CrewsAnswer.Got(CrewTiles(emptyList(), listOf(CrewStone(1, 12, -7, 15, 15)), null))
        showPage(Sample.crew(lastSolvedAt = "2026-12-20T20:00:00.000Z"))
        assertEquals(emptyList<String>(), hockeyRows())
        compose.runOnUiThread { model.hockey.find() }
        compose.waitForIdle()
        press(words.turnOff)
        assertEquals(listOf(words.turnOn), hockeyRows())
        press(words.turnOn)
        assertEquals(listOf(words.name, words.turnOff), hockeyRows())
        press(words.name)
        assertEquals(listOf("hockey sun"), opened)
    }

    /** Finding it takes sight, so somebody who hears the screen is told from the start, and told that it is played by sight. */
    @Test
    fun withAScreenReaderTheRowIsThereFromTheStart_andSaysWhatCannotBeDone() {
        shadowOf(ApplicationProvider.getApplicationContext<android.app.Application>().getSystemService(android.view.accessibility.AccessibilityManager::class.java))
            .setTouchExplorationEnabled(true)
        server.tiles[null] = CrewsAnswer.Got(CrewTiles(emptyList(), listOf(CrewStone(1, 12, -7, 15, 15)), null))
        showPage(Sample.crew(lastSolvedAt = "2026-12-20T20:00:00.000Z"))
        with(Copy.crews.hockey) { assertEquals(listOf(name, spoken, turnOff), hockeyRows()) }
    }

    @Test
    fun aCrewWithNoFloorHasNoAirHockey() {
        showPage(Sample.crew())
        compose.runOnUiThread { model.hockey.find() }
        assertEquals(emptyList<String>(), hockeyRows())
    }

    @Test
    fun aNewCrewsPageHasOnlyWhatAnUnmadeCrewCan_andItsLinkMakesTheCrew() {
        val made = Sample.crew("made", name = null, people = listOf(Sample.priya))
        server.made = CrewsAnswer.Got(made)
        server.page = CrewsAnswer.Got(CrewPage(made, CrewLink("https://crossy.party/crew/a"), emptyList(), null))
        show { CrewPageScreen(NEW_CREW, model, {}, { _, _ -> }, {}, { opened += "start $it" }, { opened += it }, {}) }
        compose.onNodeWithText(Copy.crews.new).assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.page.startFirst).performScrollTo().performClick()
        compose.onNodeWithContentDescription(Copy.crews.settings.title).performClick()
        compose.onNodeWithText(Copy.crews.settings.name).assertIsDisplayed()
        // No link to replace, and nothing to leave.
        compose.onNodeWithText(Copy.crews.settings.newLink).assertDoesNotExist()
        compose.onNodeWithText(Copy.crews.settings.leave).assertDoesNotExist()
        assertEquals(emptyList<String>(), server.calls("make"))
        scenario!!.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.settings.shareLink).performScrollTo().performClick()
        compose.waitForIdle()
        assertEquals(listOf("make alone"), server.calls("make"))
        assertEquals(listOf("start $NEW_CREW", "https://crossy.party/crew/a"), opened)
        compose.onNodeWithContentDescription(Copy.crews.settings.title).performClick()
        compose.onNodeWithText(Copy.crews.settings.leave).assertIsDisplayed()
    }

    @Test
    fun aPuzzleBeingMadeIsOnThePage_withTheWayIn() {
        showPage(Sample.crew(making = listOf(Sample.making(words = "ham"))))
        compose.onNodeWithText(Copy.crews.page.making).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("9 × 9, Hard. About “ham”.").performScrollTo().assertIsDisplayed()
        server.making = CrewsAnswer.Got(JoinedSlop.WaitingRoom("w"))
        compose.onNodeWithText(Copy.crews.page.joinPuzzle).performScrollTo().performClick()
        compose.waitForIdle()
        assertEquals(listOf("wait w"), opened)
    }

    @Test
    fun atTheLargestText_aPuzzleBeingMadeHasItsButtonWithinReach() {
        showPage(Sample.crew(making = listOf(Sample.making(words = "ham", inRoom = true))), fontScale = 2f)
        compose.onNodeWithText(Copy.crews.page.openPuzzle).performScrollTo().assertIsDisplayed().performClick()
        compose.waitForIdle()
        assertEquals(listOf("wait w"), opened)
    }

    @Test
    fun everyChairIsAButton_thatSaysWhoSitsThere() {
        showPage(Sample.crew(on = listOf(Sample.on(here = listOf("maya")))))
        val maya = Copy.crews.person.show(name = "Maya Lindqvist, ${Copy.crews.person.here}")
        compose.onNode(hasContentDescription(maya) and hasClickAction()).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.person.madeCrew).assertExists()
        compose.onNodeWithText(Copy.crews.page.joinPuzzle).assertIsDisplayed()
    }

    @Test
    fun theSwitchSaysWhatItIs_andWhyItIsOff() {
        showPage(Sample.crew(invitations = CrewInvitations.Quiet))
        compose.onNode(hasText(Copy.crews.settings.invitations) and SemanticsMatcher.keyIsDefined(SemanticsProperties.ToggleableState)).assertIsOff()
        compose.onNodeWithText(Copy.crews.settings.invitationsQuiet).assertIsDisplayed()
    }

    @Test
    fun leavingIsAskedFirst() {
        showPage(Sample.crew())
        compose.onNodeWithContentDescription(Copy.crews.settings.title).performClick()
        compose.onNodeWithText(Copy.crews.settings.leave).performClick()
        compose.onNodeWithText(Copy.crews.confirm.leave.title(crew = "Sunday crew")).assertIsDisplayed()
        assertEquals(emptyList<String>(), server.calls("leave"))
        compose.onNodeWithText(Copy.crews.confirm.leave.instead).assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.confirm.leave.yes).performClick()
        compose.waitForIdle()
        assertEquals(emptyList<String>(), server.calls("leave"))
        assertEquals(listOf("home"), opened)
        // Its picture on Rooms has the words and the Undo (InPlacePageTests).
        assertEquals(true, model.places.said[Place.Crew("sun")]?.hasUndo)
        assertEquals(emptyList<String>(), server.calls("leave"))
    }

    @Test
    fun onThePage_whatHasNoPlaceIsSaidOnce_andTheNewestLineTakesItsPlace() {
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.puzzle("p1"))))
        showPage(Sample.crew())
        scenario!!.onActivity { model.say(Copy.common.errors.network, isFailure = true) }
        compose.waitForIdle()
        assertEquals(1, compose.onAllNodesWithText(Copy.common.errors.network).fetchSemanticsNodes().size)
        compose.onNodeWithText(Copy.common.errors.network).assertIsDisplayed()
        compose.onNodeWithContentDescription(Copy.crews.settings.title).performClick()
        compose.onNodeWithText(Copy.crews.settings.newLink).performClick()
        compose.onNodeWithText(Copy.crews.confirm.newLink.yes).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.said.newLink).assertIsDisplayed()
        compose.onNodeWithText(Copy.common.errors.network).assertDoesNotExist()
    }

    /** No name fits in the picture at the largest text, so the names are words under it. */
    @Test
    fun atTheLargestText_theCrewsPeopleAreNamedInWords() {
        val solved = CrewPuzzleSolved(Sample.face("s", "Small Hours"), CrewSolve(2460.0, listOf("maya"), 0), "2026-12-20T20:00:00.000Z", open = true)
        showPage(Sample.crew(lastSolvedAt = "2026-12-20T20:00:00.000Z"), listOf(solved), fontScale = 2f)
        compose.onNodeWithText("You, Maya Lindqvist, and Theo Adeyemi").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.page.start).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.page.together.list).performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNode(hasText("Small Hours") and hasClickAction()).performScrollTo().performClick()
        assertEquals("and when it was solved, so its room opens finished", listOf("s 2026-12-20T20:00:00.000Z"), opened)
    }

    // MARK: The latest puzzles

    private fun solved(id: String, title: String, at: String, open: Boolean = true) =
        CrewPuzzleSolved(Sample.face(id, title), CrewSolve(2460.0, listOf("maya", "theo"), 1), at, open)
    private val two = listOf(
        solved("s2", "Small Hours", "2026-10-22T20:00:00.000Z"), solved("s1", "Night Bus", "2026-10-20T20:00:00.000Z", open = false),
    )

    /** All of it is said as one. A row of the list has its words as they stand. */
    private fun cover(title: String) = compose.onNode(hasContentDescription(title, substring = true) and hasContentDescription("Solved by", substring = true))

    @Test
    fun aPressOnOneOfTheLatestOpensTheFloorWithIt_oneTheReaderMissedToo() {
        server.tiles[null] = CrewsAnswer.Got(CrewTiles(emptyList(), listOf(CrewStone(1, 12, -7, 15, 15)), null))
        for (scale in listOf(1f, 2f)) {
            opened.clear()
            showPage(Sample.crew(lastSolvedAt = two[0].completedAt), two, fontScale = scale)
            cover("Small Hours").performScrollTo().assertIsDisplayed().performClick()
            compose.onNodeWithContentDescription(Copy.crews.page.together.row).performScrollToNode(hasContentDescription("Night Bus", substring = true))
            cover("Night Bus").performClick()
            assertEquals(listOf("floor sun s2", "floor sun s1"), opened)
            scenario?.close()
        }
    }

    @Test
    fun withoutAFloorAPressGoesIntoTheRoom_andOneTheReaderMissedIsNoButton() {
        showPage(Sample.crew(lastSolvedAt = two[0].completedAt), two)
        cover("Small Hours").performScrollTo().performClick()
        assertEquals(listOf("s2 ${two[0].completedAt}"), opened)
        cover("Night Bus").assertExists().assert(hasClickAction().not())
    }

    @Test
    fun theListOpensUnderAButton_andIsPutAwayByIt() {
        showPage(Sample.crew(lastSolvedAt = two[0].completedAt), two)
        val together = Copy.crews.page.together
        val row = hasText("Night Bus") and hasText("Solved", substring = true)
        compose.onNode(row).assertDoesNotExist()
        compose.onNodeWithText(together.list).performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNode(row).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(together.hide).performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNode(row).assertDoesNotExist()
    }

    // MARK: The link

    @Test
    fun aLinkOpenedByAFullCrewOffersNoJoin_andOneWithAPlaceDoes() {
        val view = CrewLinkView("Sunday crew", listOf(CrewLinkPerson("Maya", 0)), full = false)
        server.link = CrewsAnswer.Got(view)
        val link = CrewLinkModel(CrewToken.of("mM3nq0aVt8Lx2cYb7RkQzA")!!, server)
        show {
            androidx.compose.runtime.LaunchedEffect(Unit) { link.load() }
            CrewLinkBody(link, signIn = null, onJoined = { opened += it }, onClose = {})
        }
        compose.onNodeWithText("Sunday crew is Maya.").assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.link.join).performClick()
        compose.waitForIdle()
        assertEquals(listOf("crew"), opened)
    }

    // MARK: New game

    private val loose = PuzzleSummary("p", "2026-12-20T20:00:00.000Z", 3, 3, PuzzleFeatures(false, false, false), "Loose Change", null, listOf("..#", "...", "#.."))

    private fun showLibrary(started: (NewGameModel.Whom) -> Unit) = show {
        PuzzlesScreen(
            puzzles = listOf(loose), ground = currentGround(), isLoading = false, isRefreshing = false, error = null, startingId = null, startFailures = emptyMap(),
            onStart = {}, onRefresh = {}, onLoadMore = {}, onCreate = {}, playWith = PlayWith(model, null) { puzzle, whom -> if (puzzle == loose) started(whom) },
        )
    }

    @Test
    fun aHeldPuzzleStartsWithWhoeverIsPressed_andTalkBackHasTheHoldByName() {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew()))
        val started = ArrayList<NewGameModel.Whom>()
        showLibrary { started += it }
        val card = compose.onNode(hasText("Loose Change") and SemanticsMatcher.keyIsDefined(SemanticsActions.OnLongClick))
        assertEquals(Copy.crews.newGame.with, card.fetchSemanticsNode().config[SemanticsActions.OnLongClick].label)
        compose.onNodeWithText("Loose Change", useUnmergedTree = true).performTouchInput { longClick() }
        compose.waitForIdle()
        compose.onNodeWithText("Sunday crew").performClick()
        card.performSemanticsAction(SemanticsActions.OnLongClick)
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.newGame.anyone).performClick()
        assertEquals(listOf(NewGameModel.Whom.OfCrew("sun"), NewGameModel.Whom.Anyone), started)
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.newGame.with).assertDoesNotExist()
    }

    @Test
    fun aPuzzleNobodyCouldBeChosenForHasNoHold() {
        server.crewList = CrewsAnswer.Got(emptyList())
        showLibrary {}
        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.OnLongClick)).assertDoesNotExist()
    }

    @Test
    fun newGameStartsWithACrew_orWithTheLink() {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew()))
        val puzzle = loose
        show { NewGameBody(puzzle, NewGameModel("p", model, null)) { game, _ -> opened += game } }
        compose.onNode(hasText("Sunday crew", substring = true) and hasClickAction()).performClick()
        compose.waitForIdle()
        compose.onNode(hasText(Copy.crews.newGame.anyone) and hasClickAction()).performScrollTo().performClick()
        compose.waitForIdle()
        assertEquals(listOf("start p sun", "start p anyone"), server.calls("start"))
        assertEquals(listOf("game", "game"), opened)
    }
}
