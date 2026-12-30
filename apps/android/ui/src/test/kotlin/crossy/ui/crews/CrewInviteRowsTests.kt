// The crews in a room's share sheet as they are read and pressed (PROTOCOL.md section 12d, "Inviting a crew midway"), with
// what a screen reader and a keyboard meet. What they say and when the server hears is CrewInviteModelTests'. Robolectric
// drives Compose on the JVM.

package crossy.ui.crews

import android.accessibilityservice.AccessibilityServiceInfo
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.Density
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.platform.app.InstrumentationRegistry
import crossy.crews.RoomPerson
import crossy.design.Theme
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clues
import crossy.protocol.Crew
import crossy.protocol.GameAbandonedMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.PuzzleIn
import crossy.protocol.Role
import crossy.protocol.RoomCrew
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.RoomNoticeModel
import crossy.ui.ShareSheet
import crossy.ui.ShareSheetLink
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.inplace.Place
import java.util.concurrent.TimeUnit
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
import org.robolectric.shadows.ShadowLooper

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h914dp-420dpi")
class CrewInviteRowsTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val server = CrewsStandIn()
    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var crews: CrewsModel
    private lateinit var model: CrewInviteModel
    private val words get() = Copy.crews.invite

    private val sun = Sample.crew("sun", "Sunday crew")
    private val lunch = Sample.crew("lunch", "Lunch minis", listOf(Sample.maya, Sample.person("wes", "Wes Clarke")))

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

    private fun show(
        vararg list: Crew = arrayOf(sun), room: RoomCrew? = null, host: String = "maya", fontScale: Float = 1f,
        content: @Composable () -> Unit = { Column(Modifier.verticalScroll(rememberScrollState())) { CrewInviteRows(model) } },
    ) {
        server.crewList = CrewsAnswer.Got(list.toList())
        server.room = CrewsAnswer.Got(CrewRoom(room, isOver = false))
        crews = CrewsModel(server, scope)
        val people = listOf("maya", "theo").map { RoomPerson(it, if (it == host) Role.HOST else Role.SOLVER) }
        model = CrewInviteModel(crews, CrewPuzzle("g", "Tuesday Mini"), room, scope, { people }, { false }, RoomNoticeModel(crews.places, "g"))
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { activity ->
            crews.account("maya", listOf("crews"))
            crews.inFront(true)
            activity.setContent {
                CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale)) {
                    CrossyTheme(GridGround(Theme.studio, isDark = false)) { content() }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun button(text: String) = compose.onNode(hasText(text) and hasClickAction())
    private fun later(ms: Long) {
        ShadowLooper.idleMainLooper(ms, TimeUnit.MILLISECONDS)
        compose.waitForIdle()
    }

    @Test
    fun oneRowSaysTheCrewWhatAPressDoesAndWhoCanCome_andUndoStandsBesideItAfter() {
        show()
        val row = button(words.action(crew = "Sunday crew")).assertIsDisplayed()
        row.assert(hasText(words.body))
        row.performClick()
        compose.waitForIdle()
        val held = compose.onNodeWithText(words.inviting(crew = "Sunday crew")).assertIsDisplayed().fetchSemanticsNode()
        assertTrue("a screen reader hears it", SemanticsProperties.LiveRegion in held.config)
        assertTrue("and it is no button", SemanticsActions.OnClick !in held.config)
        later(1_000)
        button(Copy.crews.said.undo).performClick()
        compose.waitForIdle()
        button(words.action(crew = "Sunday crew")).assertIsDisplayed()
        later(60_000)
        assertEquals(emptyList<String>(), server.calls("invite"))
    }

    @Test
    fun theSecondOfTwoQuickTapsIsNotUndo() {
        show()
        button(words.action(crew = "Sunday crew")).performClick()
        compose.waitForIdle()
        button(Copy.crews.said.undo).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(words.inviting(crew = "Sunday crew")).assertIsDisplayed()
    }

    @Test
    fun onceTheServerHasHeardTheRowSaysSo_andTheWayOutAsksFirst() {
        server.invited = CrewsAnswer.Got(PuzzleIn.InCrew(RoomCrew(sun.brief, canRemovePuzzle = true)))
        show()
        button(words.action(crew = "Sunday crew")).performClick()
        later(8_100)
        assertEquals(listOf("invite g sun"), server.calls("invite"))
        compose.onNodeWithText(words.invited(crew = "Sunday crew")).assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.said.undo).assertDoesNotExist()
        button(Copy.crews.page.removePuzzle).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.crews.confirm.removePuzzle.bodyOn).assertIsDisplayed()
        assertEquals(emptyList<String>(), server.calls("takeOut"))
        button(Copy.crews.confirm.removePuzzle.yes).performClick()
        compose.waitForIdle()
        assertEquals(listOf("takeOut g sun"), server.calls("takeOut"))
        button(words.action(crew = "Sunday crew")).assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.said.puzzleRemoved(puzzle = "Tuesday Mini")).assertIsDisplayed()
    }

    @Test
    fun theOtherCrewsRestWhileOneIsHeld_andWhoCanComeIsSaidOnce() {
        show(sun, lunch)
        compose.onNodeWithText(words.body).assertIsDisplayed()
        button(words.action(crew = "Lunch minis")).performClick()
        compose.waitForIdle()
        compose.onNodeWithText(words.inviting(crew = "Lunch minis")).assertIsDisplayed()
        button(words.action(crew = "Sunday crew")).assertIsNotEnabled()
    }

    @Test
    fun theKeyboardGoesOnToUndo_whichHoldsTheTime() {
        show()
        val row = button(words.action(crew = "Sunday crew"))
        InstrumentationRegistry.getInstrumentation().setInTouchMode(false)
        row.performSemanticsAction(SemanticsActions.RequestFocus)
        compose.waitForIdle()
        row.performClick()
        compose.waitForIdle()
        val undo = button(Copy.crews.said.undo)
        assertEquals(true, undo.fetchSemanticsNode().config[SemanticsProperties.Focused])
        later(60_000)
        assertEquals(emptyList<String>(), server.calls("invite"))
        undo.performClick()
        compose.waitForIdle()
        assertEquals(true, button(words.action(crew = "Sunday crew")).fetchSemanticsNode().config[SemanticsProperties.Focused])
    }

    /** Compose does not say where a screen reader's focus is, so the row asks the window. */
    @Test
    fun aScreenReaderOnTheRowOrOnUndoHoldsTheTime_untilItGoesOn() {
        val manager = ApplicationProvider.getApplicationContext<android.app.Application>().getSystemService(AccessibilityManager::class.java)
        shadowOf(manager).setEnabledAccessibilityServiceList(listOf(AccessibilityServiceInfo()))
        shadowOf(manager).setEnabled(true)
        shadowOf(manager).setTouchExplorationEnabled(true)
        show(sun, lunch)
        button(words.action(crew = "Sunday crew")).performClick()
        compose.waitForIdle()
        reads(button(Copy.crews.said.undo).fetchSemanticsNode().id)
        later(60_000)
        assertEquals(emptyList<String>(), server.calls("invite"))
        reads(compose.onNodeWithText(words.body).fetchSemanticsNode().id)
        later(8_100)
        assertEquals(listOf("invite g sun"), server.calls("invite"))
    }

    /** The screen reader goes to this. The row asks on the page's own clock, which only a test moves. */
    private fun reads(id: Int) {
        focuses(id)
        compose.mainClock.advanceTimeBy(500)
        compose.waitForIdle()
    }

    private fun focuses(id: Int) = scenario!!.onActivity {
        fun find(view: View): View? = if (view.accessibilityNodeProvider != null) view else (view as? ViewGroup)?.let { group ->
            (0 until group.childCount).firstNotNullOfOrNull { find(group.getChildAt(it)) }
        }
        val provider = find(it.window.decorView)!!.accessibilityNodeProvider
        assertTrue("$id is there", provider.createAccessibilityNodeInfo(id) != null)
        assertTrue("$id takes the focus", provider.performAction(id, AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null))
    }

    @Test
    @Config(qualifiers = "w320dp-h568dp-mdpi")
    fun atTheLargestTextOnASmallPhone_everyRowAndUndoCanBeReached() {
        val long = Sample.crew("long", "The Thursday Night Crossword Association")
        show(sun, lunch, long, fontScale = 2f)
        button(words.action(crew = long.name!!)).performScrollTo().performClick()
        compose.waitForIdle()
        button(Copy.crews.said.undo).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(words.inviting(crew = long.name!!)).performScrollTo().assertIsDisplayed()
    }

    // MARK: The sheet

    private fun sheet() = @Composable {
        ShareSheet(
            ground = GridGround(Theme.studio, isDark = false), code = "K7M2QX9P", link = ShareSheetLink("https://crossy.ing/K7M2QX9P", GameStatus.ONGOING, null),
            onSystemShare = {}, onCopyLink = {}, onDismiss = {}, crews = model,
        )
    }

    @Test
    fun theCrewsStandOverTheLink_andTheRoomIsReadAsTheSheetOpens() {
        show { sheet()() }
        val crew = button(words.action(crew = "Sunday crew")).assertIsDisplayed().fetchSemanticsNode().positionInRoot
        assertTrue(crew.y < button(Copy.room.share.copyLink).fetchSemanticsNode().positionInRoot.y)
        assertEquals(listOf("room g"), server.calls("room"))
    }

    @Test
    fun withNoCrewInCommonWithTheHost_theSheetIsAsItWas() {
        show(host = "oskar") { sheet()() }
        compose.onNodeWithText("K7M2QX9P").assertIsDisplayed()
        button(Copy.room.share.copyLink).assertIsDisplayed()
        compose.onNodeWithText("crew", substring = true, ignoreCase = true).assertDoesNotExist()
    }

    // MARK: In the room

    private var isInRoom by mutableStateOf(true)

    /** What the room says in its clue bar. */
    private val said: List<String> get() = listOfNotNull(crews.said(Place.Room("g")))

    /** The room with its share sheet closed, one press on its way. */
    private fun press(store: GameStore) {
        server.invited = CrewsAnswer.Got(PuzzleIn.InCrew(RoomCrew(sun.brief, canRemovePuzzle = true)))
        show {
            val finish = remember { CrewFinishRoom(crews, "g", "Tuesday Mini", CrewRoom(isOver = false), onNext = {}, onCrew = {}) }
            if (isInRoom) model = rememberCrewInvite(finish, store, PUZZLE, isOut = { false }, remember { RoomNoticeModel(crews.places, "g") })!!
        }
        scenario!!.onActivity { model.invite(sun.brief) }
        compose.waitForIdle()
        assertEquals(emptyList<String>(), server.calls("invite"))
    }

    private fun store(sync: Boolean = true) = GameStore().also {
        val seats = listOf("maya", "theo").mapIndexed { i, id -> Participant(id, id, "#000001", if (i == 0) Role.HOST else Role.SOLVER, connected = true) }
        val board = Board(
            seq = 1, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(9) { Cell(null, null) },
            checkedWrongCells = emptyList(), checkCount = 0, participants = seats, cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
        )
        if (sync) it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("maya", Role.HOST), board))) else it.seedRoster(seats)
    }

    @Test
    fun thePressIsSentAsTheAppGoesOutOfSight_andTheRoomSaysWhatCameOfItOnceItIsBack() {
        press(store())
        scenario!!.moveToState(Lifecycle.State.STARTED)
        compose.waitForIdle()
        assertEquals("paused is still in sight", emptyList<String>(), server.calls("invite"))
        scenario!!.moveToState(Lifecycle.State.CREATED)
        ShadowLooper.idleMainLooper()
        assertEquals(listOf("invite g sun"), server.calls("invite"))
        assertEquals(emptyList<String>(), said)
        scenario!!.moveToState(Lifecycle.State.RESUMED)
        compose.waitForIdle()
        assertEquals(listOf(words.invited(crew = "Sunday crew")), said)
    }

    @Test
    fun thePressIsSentAsTheRoomIsLeft_andThePageAfterSaysWhatCameOfIt() {
        press(store())
        isInRoom = false
        compose.waitForIdle()
        assertEquals(listOf("invite g sun"), server.calls("invite"))
        assertEquals(words.invited(crew = "Sunday crew"), crews.said())
        assertEquals(emptyList<String>(), said)
    }

    @Test
    fun thePressIsDroppedWhenThePuzzleIsSolvedFirst() {
        val store = store()
        press(store)
        scenario!!.onActivity {
            store.receive(ServerMessage.GameAbandoned(GameAbandonedMessage(seq = 2, by = "maya", at = "2026-12-22T19:58:00.000Z")))
        }
        later(60_000)
        isInRoom = false
        compose.waitForIdle()
        assertEquals(emptyList<String>(), server.calls("invite"))
    }

    @Test
    fun noCrewIsOfferedUntilTheRoomHasSaidWhoIsInIt() {
        val store = store(sync = false)
        show {
            val finish = remember { CrewFinishRoom(crews, "g", "Tuesday Mini", CrewRoom(isOver = false), onNext = {}, onCrew = {}) }
            CrewInviteRows(rememberCrewInvite(finish, store, PUZZLE, isOut = { false }, remember { RoomNoticeModel(crews.places, "g") })!!)
        }
        compose.onNodeWithText(words.action(crew = "Sunday crew")).assertDoesNotExist()
    }

    private companion object {
        val PUZZLE = ClientPuzzle(rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(), clues = Clues(emptyList(), emptyList()))
    }
}
