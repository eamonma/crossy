// Stepping back from the board in the room itself (PROTOCOL.md section 12g): the faces, two fingers and the system's
// back, what a press on somebody and on yourself does, the crew's people still to come, a colour changed and one
// refused, and how a room opens. With AROUND_PICTURES a folder, what is seen is kept there.
// Robolectric drives Compose on the JVM. Where everyone stands and how it moves are AroundPlacesTests' and
// AroundMotionTests'.

package crossy.ui.around

import android.graphics.Bitmap
import android.graphics.Canvas
import android.provider.Settings
import android.view.View
import android.view.accessibility.AccessibilityManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.CrewBrief
import crossy.protocol.CrewPerson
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
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h914dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AroundRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private val sent = ArrayList<Int>()
    private val removed = ArrayList<String>()
    private var known: RoomColour? = RoomColour(3, listOf(7, 9))
    private var asked = 0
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

    /** A crew of these, the ones in [company] in the colours they have there, and [Participant]s of any of them. */
    private val names = listOf("Priya", "Theo", "Maya", "Sena", "Ivo", "Noor", "Kit", "Alexandra Hamilton", "Bea", "Jun", "Rosa", "Olek")
    private val slots = listOf(3, 1, 5, 2, 0, 4, 6, 7, 8, 9, 10, 11)
    private fun idOf(i: Int) = if (i == 0) "me" else names[i].lowercase()
    private fun crew(people: Int) = CrewBrief("c", "Tuesday crew", List(people) { CrewPerson(idOf(it), names[it], null, slots[it], null, asked = it == 4) })
    private fun here(vararg which: Int) =
        which.map { Participant(idOf(it), names[it], RoomColour.wire(slots[it]), if (it == 0) Role.HOST else Role.SOLVER, connected = true) }

    private fun arrive(people: List<Participant>) {
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", Role.HOST), boardOf(people))))
        compose.waitForIdle()
    }

    private lateinit var boardOf: (List<Participant>) -> Board

    private fun open(
        people: List<Participant> = company, status: GameStatus = GameStatus.ONGOING, opensAs: String? = null, started: Boolean = true,
        fontScale: Float = 1f, puzzle: ClientPuzzle = PUZZLE, crew: CrewBrief? = null, density: Float = 1f, ground: GridGround = GridGround.STUDIO,
    ) {
        store = GameStore()
        val done = status == GameStatus.COMPLETED
        boardOf = { members -> Board(
            seq = 1, status = status, firstFillAt = "2026-12-22T19:00:00.000Z".takeIf { started }, completedAt = "2026-12-22T19:58:00.000Z".takeIf { done },
            abandonedAt = null, cells = List(puzzle.rows * puzzle.cols) { if (it in 3..4) Cell("A", "theo") else Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = members, cursors = if (members.any { it.userId == "theo" }) listOf(Cursor("theo", 8, Direction.DOWN)) else emptyList(), recentCommandIds = emptyList(), stats = null,
        ) }
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", Role.HOST), boardOf(people))))
        val around = AroundRoom(opensAs, RoomColours(crew, ask = { asked += 1; known }, change = { slot -> sent += slot; answer(slot).also { if (it is RoomColourChange.Changed) known = it.colour } }))
        scenario?.close()
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalDensity provides Density(density, fontScale), LocalAroundClock provides { compose.mainClock.currentTime / 1000.0 }) {
                    CrossyTheme(ground) {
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

    // MARK: Alone

    private val mine get() = compose.onNodeWithContentDescription(Copy.room.roster.label(count = 1))
    private val taken get() = compose.onAllNodes(hasContentDescription("Take ", substring = true))

    @Test
    fun aloneTheBoardStepsBack_andElevenColoursComeOutFromYou() {
        known = RoomColour(3, (0 until 12) - 3)
        open(people = company.take(1), opensAs = "alone")
        assertAway(false)
        mine.performClick()
        compose.waitForIdle()
        assertAway(true)
        taken.assertCountEquals(0)
        assertEquals("asked as the board stepped back", 1, asked)
        compose.onNodeWithContentDescription("You, pink").performClick()
        compose.waitForIdle()
        taken.assertCountEquals(11)
        assertEquals("and a press finds the answer there", 1, asked)
        for (one in taken.fetchSemanticsNodes()) assertTrue("${one.boundsInRoot}", one.size.width >= 44 && one.size.height >= 44)
        compose.onNodeWithContentDescription("You, pink").performClick()
        compose.waitForIdle()
        taken.assertCountEquals(0)
        assertAway(true)
    }

    @Test
    fun beingLeftAloneDoesNotBringTheBoardBack() {
        open()
        faces.performClick()
        compose.waitForIdle()
        arrive(company.take(1))
        assertAway(true)
        compose.onNodeWithContentDescription("You, pink").assertIsDisplayed()
    }

    @Test
    fun anAnswerThatIsLateBringsTheColoursWhenItComes() {
        known = null
        open()
        pressMine()
        taken.assertCountEquals(0)
        compose.onNodeWithText(Copy.room.around.yourColour).assertIsDisplayed()
        known = RoomColour(3, listOf(7, 9))
        compose.onNodeWithContentDescription("You, pink").performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("You, pink").performClick()
        compose.waitForIdle()
        taken.assertCountEquals(2)
    }

    // MARK: The crew's people still to come

    @Test
    fun aCrewStillToComeStandsThere_andFillsAsTheyComeIn() {
        open(people = here(0, 1), crew = crew(5))
        compose.onNodeWithContentDescription(Copy.room.roster.label(count = 2)).performClick()
        compose.waitForIdle()
        for (one in listOf("You, pink", "Theo, orange", "Maya, blue, not here yet", "Sena, teal, not here yet", "Ivo, violet, not here yet")) {
            compose.onNodeWithContentDescription(one).assertIsDisplayed()
        }
        val sena = compose.onNodeWithContentDescription("Sena, teal, not here yet")
        assertEquals("nothing to do to somebody who is not here", emptyList<Any>(), sena.fetchSemanticsNode().config.getOrNull(SemanticsActions.CustomActions).orEmpty())
        val where = sena.fetchSemanticsNode().boundsInRoot
        sena.performClick()
        compose.waitForIdle()
        compose.onNode(hasText("Not here yet  Teal")).assertIsDisplayed()
        compose.onNodeWithText(Copy.room.roster.goTo).assertDoesNotExist()
        compose.onNodeWithText(Copy.room.roster.remove.action).assertDoesNotExist()
        // They come in, with their place pressed.
        arrive(here(0, 1, 3))
        val came = compose.onNodeWithContentDescription("Sena, teal")
        came.assertIsSelected()
        assertEquals("where their outline stood", where, came.fetchSemanticsNode().boundsInRoot)
        compose.onNodeWithText(Copy.room.roster.remove.action).assertIsDisplayed()
        // And are removed again, which is not still to come.
        arrive(here(0, 1))
        compose.onAllNodes(hasContentDescription("Sena", substring = true)).assertCountEquals(0)
    }

    @Test
    fun outlinesAreNoCompany_soTheRoomDoesNotOpenThatWay() {
        open(people = here(0), crew = crew(5), opensAs = "outlines")
        assertAway(false)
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
    fun withThePuzzleOver_aPressOpensTheList() {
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

    /** The middle of each free colour now, by its name. */
    private fun colours(): Map<String, Offset> = taken.fetchSemanticsNodes().associate { it.config[SemanticsProperties.ContentDescription].single() to it.boundsInRoot.center }

    private fun frame(count: Int = 1) = repeat(count) {
        compose.mainClock.advanceTimeByFrame()
        // What was composed in it is laid out.
        compose.waitForIdle()
    }

    /** The furthest any of them went between two looks at them. */
    private fun furthest(from: Map<String, Offset>, to: Map<String, Offset>) = to.maxOf { (id, at) -> (at - from.getValue(id)).getDistance() }

    @Test
    fun aPressMidwayTurnsTheColoursRoundWhereTheyAre() {
        known = RoomColour(3, (0 until 12) - listOf(1, 3, 5))
        open()
        pressMine()
        val out = colours()
        val you = compose.onNodeWithContentDescription("You, pink")
        you.performClick()
        compose.waitForIdle()
        compose.mainClock.autoAdvance = false
        fun press() = you.performSemanticsAction(SemanticsActions.OnClick)
        press()
        frame(2)
        var was = colours()
        assertTrue("from under the board", furthest(out, was) > 25)
        repeat(9) {
            frame()
            val now = colours()
            assertTrue("nothing jumps: ${furthest(was, now)}", furthest(was, now) < 8)
            was = now
        }
        // The nearest to you go first, so they are the ones to turn round part of the way out.
        val half = was.getValue("Take slate")
        val start = out.getValue("Take slate")
        assertTrue("on its way", (half - start).getDistance() in 2f..25f)
        press()
        frame()
        assertEquals("nobody presses one that is leaving", 0, taken.fetchSemanticsNodes().size)
        frame(2)
        press()
        frame(2)
        val turned = colours().getValue("Take slate")
        assertTrue("from where it was: $half, then $turned", (half - turned).getDistance() < 8)
        compose.mainClock.autoAdvance = true
        compose.waitForIdle()
        assertTrue(furthest(out, colours()) < 0.5f)
    }

    /** The whole room: while the colours are on their way one state is written, and that is theirs (AroundModelTests
     *  has who reads it). */
    @Test
    fun nothingElseInTheRoomChangesWhileTheColoursMove() {
        known = RoomColour(3, (0 until 12) - listOf(1, 3, 5))
        open()
        pressMine()
        val you = compose.onNodeWithContentDescription("You, pink")
        you.performClick()
        compose.waitForIdle()
        compose.mainClock.autoAdvance = false
        you.performSemanticsAction(SemanticsActions.OnClick)
        // The line and the light on your own squares have come up by then.
        frame(18)
        val was = colours()
        Snapshot.sendApplyNotifications()
        val written = HashSet<Any>()
        val observer = Snapshot.registerApplyObserver { changed, _ -> written.addAll(changed) }
        frame(6)
        Snapshot.sendApplyNotifications()
        observer.dispose()
        assertTrue("they are moving ${was.size}", furthest(was, colours()) > 0.5f)
        assertEquals("$written", 1, written.size)
        compose.mainClock.autoAdvance = true
    }

    @Test
    fun withReducedMotionTheColoursFadeInWhereTheyStand() {
        val resolver = ApplicationProvider.getApplicationContext<android.app.Application>().contentResolver
        Settings.Global.putFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        try {
            open()
            faces.performClick()
            compose.waitForIdle()
            compose.mainClock.autoAdvance = false
            compose.onNodeWithContentDescription("You, pink").performSemanticsAction(SemanticsActions.OnClick)
            frame(4)
            val at = colours()
            assertEquals(2, at.size)
            val spot = at.values.first()
            val seen = ArrayList<Int>()
            repeat(40) {
                frame()
                assertEquals("nothing travels", at, colours())
                seen += screen().getPixel(spot.x.toInt(), spot.y.toInt())
            }
            assertTrue("more of them shows with each frame: ${seen.map(Integer::toHexString)}", seen.distinct().size > 5)
            compose.mainClock.autoAdvance = true
        } finally {
            Settings.Global.putFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        }
    }

    private fun screen(): Bitmap {
        lateinit var pixels: Bitmap
        scenario!!.onActivity {
            // The room, without the title bar that an activity of no app's own has over it.
            val view = it.findViewById<View>(android.R.id.content)
            pixels = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
        }
        return pixels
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

    // MARK: Pictures

    /** Everything to be looked at, on the smallest phone and a tall one. */
    @Test
    fun pictures() {
        val folder = System.getenv("AROUND_PICTURES")
        assumeTrue(folder != null)
        fun save(name: String) = File(folder, "$name.png").apply { parentFile?.mkdirs() }.outputStream().use { screen().compress(Bitmap.CompressFormat.PNG, 100, it) }
        fun away(phone: String, count: Int, crew: Int?, ground: GridGround, fontScale: Float = 1f) {
            RuntimeEnvironment.setQualifiers(phone)
            val everybody = (0 until (crew ?: count)).toList()
            known = RoomColour(3, (0 until 12) - everybody.map { slots[it] }.toSet())
            open(people = here(*(0 until count).toList().toIntArray()), puzzle = WIDE, crew = crew?.let(::crew), density = 2f, ground = ground, fontScale = fontScale)
            compose.onNodeWithContentDescription(Copy.room.roster.label(count = count)).performClick()
            compose.waitForIdle()
        }
        fun press(name: String) = compose.onNode(hasContentDescription(name, substring = true) and hasClickAction()).performSemanticsAction(SemanticsActions.OnClick)
        val phones = listOf("small" to "w360dp-h741dp-xhdpi", "tall" to "w412dp-h971dp-xhdpi")
        for ((phone, size) in phones) {
            for (ground in listOf(GridGround.STUDIO, GridGround.OBSERVATORY)) {
                val light = if (ground.isDark) "dark" else "light"
                for ((name, count, crew, pick) in listOf(
                    Shot("alone", 1, null, null), Shot("alone-colours", 1, null, "You, "), Shot("two-colours", 2, null, "You, "), Shot("five-colours", 5, null, "You, "), Shot("seven-colours", 7, null, "You, "),
                    Shot("two-of-five", 2, 5, null), Shot("two-of-five-outline", 2, 5, "Sena, "), Shot("two-of-five-colours", 2, 5, "You, "), Shot("three-of-twelve", 3, 12, "Sena, "),
                )) {
                    away(size, count, crew, ground)
                    pick?.let(::press)
                    compose.waitForIdle()
                    save("$phone-$light-$name")
                }
            }
            for ((name, count, crew, pick) in listOf(Shot("alone-colours", 1, null, "You, "), Shot("three-of-twelve", 3, 12, "Sena, "), Shot("two-of-five-colours", 2, 5, "You, "))) {
                away(size, count, crew, GridGround.STUDIO, fontScale = 2f)
                pick?.let(::press)
                compose.waitForIdle()
                save("$phone-largest-$name")
            }
        }
        for (count in listOf(1, 5)) {
            away(phones[0].second, count, null, GridGround.STUDIO)
            compose.mainClock.autoAdvance = false
            for (leg in listOf("come", "gone")) {
                press("You, ")
                for (i in 0..40) {
                    if (i % 3 == 0) save("film-$count-$leg-%04d".format(i * 16))
                    frame()
                }
                frame(40)
            }
            compose.mainClock.autoAdvance = true
        }
    }

    private data class Shot(val name: String, val here: Int, val crew: Int?, val press: String?)

    private companion object {
        val WIDE = ClientPuzzle(15, 15, listOf(4, 10, 19, 25, 34, 40, 52, 63, 75, 80, 88, 97, 127, 136, 144, 149, 161, 172, 184, 190, 199, 205, 214, 220), emptyList(), Clues(listOf(Clue(1, "It goes round a board", (0 until 4).toList())), emptyList()))
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = listOf(Clue(1, "Pet", listOf(0, 1, 2)), Clue(4, "Middle", listOf(3, 4, 5)), Clue(5, "Last", listOf(6, 7, 8))),
                down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Centre", listOf(1, 4, 7)), Clue(3, "Right", listOf(2, 5, 8))),
            ),
        )
    }
}
