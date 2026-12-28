// Stepping back from the board in the room itself (PROTOCOL.md section 12g): the faces, two fingers and the system's
// back, what a press on somebody and on yourself does, a colour changed and one refused, and how a room opens.
// Robolectric drives Compose on the JVM. Where everyone stands and how it moves are AroundPlacesTests' and
// AroundMotionTests'.

package crossy.ui.around

import android.view.accessibility.AccessibilityManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.Cursor
import crossy.protocol.Direction
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.RoomScreen
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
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
@Config(sdk = [35], qualifiers = "w411dp-h914dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AroundRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private val sent = ArrayList<Int>()
    private val removed = ArrayList<String>()
    private var known = RoomColour(3, listOf(7, 9))
    private var answer: (Int) -> RoomColourChange = { RoomColourChange.Changed(RoomColour(it, listOf(3, 7))) }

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

    private val company = listOf(
        Participant("me", "Priya", "#000003", Role.HOST, connected = true),
        Participant("theo", "Theo", "#000001", Role.SOLVER, connected = true),
        Participant("maya", "Maya", "#000005", Role.SOLVER, connected = false),
    )

    private fun open(
        people: List<Participant> = company, status: GameStatus = GameStatus.ONGOING, opensAs: String? = null, started: Boolean = true,
        fontScale: Float = 1f, puzzle: ClientPuzzle = PUZZLE,
    ) {
        store = GameStore()
        val done = status == GameStatus.COMPLETED
        val board = Board(
            seq = 1, status = status, firstFillAt = "2026-12-22T19:00:00.000Z".takeIf { started }, completedAt = "2026-12-22T19:58:00.000Z".takeIf { done },
            abandonedAt = null, cells = List(puzzle.rows * puzzle.cols) { if (it in 3..4) Cell("A", "theo") else Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = people, cursors = listOf(Cursor("theo", 8, Direction.DOWN)), recentCommandIds = emptyList(), stats = null,
        )
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", Role.HOST), board)))
        val around = AroundRoom(opensAs, RoomColours(null, ask = { known }, change = { slot -> sent += slot; answer(slot).also { if (it is RoomColourChange.Changed) known = it.colour } }))
        scenario?.close()
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalDensity provides Density(1f, fontScale)) {
                    CrossyTheme(GridGround.STUDIO) {
                        RoomScreen(store = store, puzzle = puzzle, roomName = "Room", around = around, onKick = { id -> removed += id })
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private val faces get() = compose.onNodeWithContentDescription(Copy.room.roster.label(count = 3))
    private val theo get() = compose.onNodeWithContentDescription("Theo, orange")
    private val back get() = compose.onNodeWithContentDescription(Copy.room.around.back)
    private fun colourOf(id: String) = store.render.value.participants.first { it.userId == id }.color

    private fun assertAway(isAway: Boolean) = if (isAway) back.assertExists() else back.assertDoesNotExist()

    // MARK: There and back

    @Test
    fun theFacesStepBackToEveryone_andAPressBesideThemComesBack() {
        open()
        assertAway(false)
        faces.performClick()
        compose.waitForIdle()
        theo.assertIsDisplayed()
        compose.onNodeWithContentDescription("Maya, blue, away").assertIsDisplayed()
        compose.onNodeWithContentDescription("You, pink").assertIsDisplayed()
        compose.onRoot().performTouchInput { click(Offset(6f, 80f)) }
        compose.waitForIdle()
        assertAway(false)
        assertEquals("nothing was typed or chosen", null, store.render.value.renderValue(0))
    }

    @Test
    fun aLetterGoesInAndBringsTheBoardBack() {
        open()
        faces.performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("B").performClick()
        compose.waitForIdle()
        assertAway(false)
        assertEquals("B", store.render.value.renderValue(0))
    }

    @Test
    fun theSystemsBackGoesInToTheBoardFirst() {
        open()
        faces.performClick()
        compose.waitForIdle()
        scenario!!.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        compose.waitForIdle()
        assertAway(false)
        assertTrue("and the room is still there", scenario!!.state.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED))
    }

    @Test
    fun twoFingersCloserStepBack_andTwoThatPartComeBack() {
        // A board that has something to zoom into.
        open(puzzle = ClientPuzzle(15, 15, emptyList(), emptyList(), Clues(listOf(Clue(1, "Wide", (0 until 15).toList())), emptyList())))
        fun pinch(from: Float, to: Float) {
            compose.onRoot().performTouchInput {
                val middle = Offset(205f, 330f)
                down(0, middle - Offset(from, 0f))
                down(1, middle + Offset(from, 0f))
                for (i in 1..10) {
                    val at = from + (to - from) * i / 10
                    updatePointerTo(0, middle - Offset(at, 0f))
                    updatePointerTo(1, middle + Offset(at, 0f))
                    move()
                }
                up(0)
                up(1)
            }
            compose.waitForIdle()
        }
        pinch(from = 140f, to = 60f)
        assertAway(true)
        pinch(from = 60f, to = 150f)
        assertAway(false)
        // Larger at the board is a zoom, and the board zoomed in stops at its whole self before anything steps back.
        pinch(from = 60f, to = 150f)
        assertAway(false)
        pinch(from = 150f, to = 60f)
        assertAway(false)
        pinch(from = 150f, to = 60f)
        assertAway(true)
    }

    // MARK: The list

    @Test
    fun holdingTheFacesOpensTheListOfPeople() {
        open()
        faces.performTouchInput { longClick() }
        compose.waitForIdle()
        compose.onNodeWithText(Copy.room.roster.title).assertIsDisplayed()
        assertAway(false)
    }

    @Test
    fun withNobodyElseHere_orThePuzzleOver_aPressOpensTheList() {
        open(people = company.take(1))
        compose.onNodeWithContentDescription(Copy.room.roster.label(count = 1)).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.room.roster.title).assertIsDisplayed()
        open(status = GameStatus.COMPLETED)
        faces.performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.room.roster.title).assertIsDisplayed()
        assertAway(false)
    }

    @Test
    fun aScreenReadersPressOpensTheList_andSteppingBackIsAnActionByName() {
        val access = ApplicationProvider.getApplicationContext<android.app.Application>().getSystemService(AccessibilityManager::class.java)
        shadowOf(access).setTouchExplorationEnabled(true)
        try {
            open(opensAs = "spoken")
            assertAway(false)
            val actions = faces.fetchSemanticsNode().config.getOrNull(SemanticsActions.CustomActions).orEmpty()
            compose.runOnUiThread { actions.single { it.label == Copy.room.around.step }.action() }
            compose.waitForIdle()
            assertAway(true)
            // And everything a person can be asked is an action on them.
            assertEquals(
                listOf(Copy.room.roster.goTo, Copy.room.roster.remove.action),
                theo.fetchSemanticsNode().config.getOrNull(SemanticsActions.CustomActions)?.map { it.label },
            )
            back.performClick()
            compose.waitForIdle()
            faces.performClick()
            compose.waitForIdle()
            compose.onNodeWithText(Copy.room.roster.title).assertIsDisplayed()
        } finally {
            shadowOf(access).setTouchExplorationEnabled(false)
        }
    }

    // MARK: Somebody else

    @Test
    fun aPressOnSomebodySaysWhoTheyAre_andGoToFollowsThemBackToTheBoard() {
        open()
        faces.performClick()
        compose.waitForIdle()
        theo.performClick()
        compose.waitForIdle()
        theo.assertIsSelected()
        compose.onNode(hasText("Orange  2 squares", substring = true)).assertIsDisplayed()
        compose.onNodeWithText(Copy.room.roster.goTo).performClick()
        compose.waitForIdle()
        assertAway(false)
        val grid = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3))).fetchSemanticsNode()
        assertTrue(grid.config.getOrNull(SemanticsProperties.StateDescription).orEmpty().contains("Row 3, column 3", ignoreCase = true))
    }

    @Test
    fun theHostRemovesSomebodyFromTheirPlace_afterOneQuestion() {
        open()
        faces.performClick()
        compose.waitForIdle()
        theo.performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.room.roster.remove.action).performClick()
        compose.waitForIdle()
        assertEquals(emptyList<String>(), removed)
        compose.onNodeWithText(Copy.room.roster.remove.confirm).performClick()
        compose.waitForIdle()
        assertEquals(listOf("theo"), removed)
    }

    // MARK: Your colour

    private fun pressMine() {
        faces.performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("You, pink").performClick()
        compose.waitForIdle()
    }

    @Test
    fun yourOwnPlaceBringsOutTheFreeColours_andAPressOnOneHasIt() {
        open()
        pressMine()
        compose.onNodeWithText(Copy.room.around.yourColour).assertIsDisplayed()
        compose.onNodeWithContentDescription("Take brown").assertIsDisplayed()
        compose.onNodeWithContentDescription("Take sky blue").performClick()
        compose.waitForIdle()
        assertEquals(listOf(9), sent)
        assertEquals(RoomColour.wire(9), colourOf("me"))
        compose.onNodeWithContentDescription("You, sky blue").assertIsSelected()
        compose.onNodeWithContentDescription("Take pink").assertExists()
    }

    @Test
    fun aRefusedColourGoesBack_withALineThatSaysSo() {
        open()
        answer = { RoomColourChange.Taken(RoomColour(3, listOf(7))) }
        pressMine()
        compose.onNodeWithContentDescription("Take sky blue").performClick()
        compose.waitForIdle()
        assertEquals("#000003", colourOf("me"))
        compose.onNodeWithText("Somebody else has sky blue now").assertIsDisplayed()
        compose.onNodeWithContentDescription("Take sky blue").assertDoesNotExist()
        compose.onNodeWithContentDescription("Take brown").assertIsDisplayed()
    }

    // MARK: How a room opens

    @Test
    fun aRoomWithCompanyOpensThisWayOnce_forALookRound() {
        compose.mainClock.autoAdvance = false
        open(opensAs = "looked")
        compose.mainClock.advanceTimeBy(900)
        assertAway(true)
        compose.mainClock.advanceTimeBy(3_000)
        assertAway(false)
        compose.mainClock.autoAdvance = true
        open(opensAs = "looked")
        assertAway(false)
    }

    @Test
    fun whoeverStartedThePuzzleHasEverybodyUntilTheirFirstPress() {
        compose.mainClock.autoAdvance = false
        open(opensAs = "started", started = false)
        compose.mainClock.advanceTimeBy(4_000)
        assertAway(true)
        compose.mainClock.autoAdvance = true
        compose.onNodeWithContentDescription("B").performClick()
        compose.waitForIdle()
        assertAway(false)
    }

    @Test
    fun aFinishedRoomNeverOpensThatWay() {
        open(opensAs = "over", status = GameStatus.COMPLETED)
        assertAway(false)
    }

    @Test
    fun atTheLargestTextTheLineAndItsButtonsAreWhole() {
        open(fontScale = 2f)
        faces.performClick()
        compose.waitForIdle()
        theo.performClick()
        compose.waitForIdle()
        for (label in listOf(Copy.room.roster.goTo, Copy.room.roster.remove.action)) compose.onNodeWithText(label).assertIsDisplayed()
        compose.onNode(hasText("Theo", substring = true)).assertIsDisplayed()
    }

    private companion object {
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = listOf(Clue(1, "Pet", listOf(0, 1, 2)), Clue(4, "Middle", listOf(3, 4, 5)), Clue(5, "Last", listOf(6, 7, 8))),
                down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Centre", listOf(1, 4, 7)), Clue(3, "Right", listOf(2, 5, 8))),
            ),
        )
    }
}
