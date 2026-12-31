// A crew's floor as it is read and pressed without being seen: the table first, then every puzzle, the last solved
// first, and a puzzle in the hand with its own things to do. And the list there is on a phone that cannot draw a floor.
// Robolectric drives Compose on the JVM, which has no graphics chip.

package crossy.ui.floor

import android.content.ComponentName
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.crews.CrewWords
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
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
@Config(sdk = [35], qualifiers = "w411dp-h914dp-420dpi")
class FloorScreenTests {
    @get:Rule val compose = createEmptyComposeRule()
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val stage = FloorStage(RuntimeEnvironment.getApplication(), draws = false)
    private val answer = FloorFixture.answer(10)
    private val words = FloorWords(FloorFixture.PEOPLE, FloorFixture.YOU)
    private val laid = Copy.crews.laid
    private val opened = ArrayList<Int>()
    private var backs = 0

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = RuntimeEnvironment.getApplication()
        Settings.Global.putFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        shadowOf(context.packageManager).addActivityIfNotPresent(ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
        stage.close()
    }

    private fun show(fontScale: Float = 1f, content: @Composable () -> Unit) {
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity { activity ->
            activity.setContent {
                CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale)) {
                    CrossyTheme(GridGround.STUDIO, content)
                }
            }
        }
    }
    private fun showFloor(isSpoken: Boolean = true, fontScale: Float = 1f, takesUp: Int? = null, laid: FloorLaid = FloorLaid.of(answer.stones, answer.tiles)) = show(fontScale) {
        FloorScreen(
            stage, laid, answer.tiles, words, FloorFixture.chairs, GridGround.STUDIO, name = "Sunday crew",
            onBack = { backs++ }, onOpen = { opened += it.number }, isSpoken = isSpoken, hockey = FloorHockeyWay(keeps, "sun"), takesUp = takesUp,
        )
    }
    private val keeps = CrewHockey().apply {
        belongs("ada")
        find()
    }

    /** The reader has taken a mallet, and the wall is up. */
    private fun playHockey() {
        // Each animal comes up as its picture does, one picture after another.
        compose.waitForIdle()
        while (stage.isFetching) {
            Thread.sleep(5)
            compose.waitForIdle()
        }
        run(2f)
        compose.runOnUiThread {
            // As large as the view on it would be.
            world.frame = FloorFrame(V2(411f, 914f), top = 116f, left = 12f, bottom = 136f, right = 12f)
            stage.rink.canDraw = true
            stage.rink.take(finger = null, id = null)
        }
        run(1.5f)
        compose.waitForIdle()
    }
    private val world: FloorWorld get() = stage.world!!

    /** Nothing draws here, so time goes by when it is told to. */
    private fun run(seconds: Float) = compose.runOnUiThread {
        repeat((seconds * 120).toInt()) { world.step(1f / 120) }
        stage.sayNow()
    }

    @Test
    fun everyPuzzleIsInTheList_theLastSolvedFirst_andAPressTakesItUp() {
        showFloor()
        compose.onNodeWithContentDescription(laid.goBack).assertExists()
        compose.onNodeWithContentDescription(words.all(answer.tiles.getValue(10))).assertExists()
        val list = compose.onNode(hasScrollToIndexAction())
        for (number in 10 downTo 1) list.performScrollToNode(hasContentDescription(words.all(answer.tiles.getValue(number))))
        compose.onNodeWithContentDescription(words.all(answer.tiles.getValue(1))).performClick()
        run(3f)
        compose.waitForIdle()
        assertEquals(0, stage.sight.held)
        val held = words.puzzle(answer.tiles.getValue(1), isUp = true).spoken
        compose.onNodeWithContentDescription(held).assertExists()
        for (does in listOf(Copy.crews.page.openPuzzle, laid.turn, laid.play, laid.back)) compose.onNodeWithContentDescription(does).assertExists()
        compose.onAllNodesWithContentDescription(laid.goBack).assertCountEquals(0)
        compose.onNodeWithContentDescription(laid.back).performClick()
        run(2f)
        compose.waitForIdle()
        assertNull(stage.sight.held)
        compose.onNodeWithContentDescription(laid.goBack).assertExists()
    }

    @Test
    fun aPuzzleInTheHand_turnsOverToItsWords_playsBack_andOpensItsRoom() {
        showFloor()
        compose.runOnUiThread { stage.takeUp(0) }
        run(3f)
        compose.onNodeWithContentDescription(laid.turn).performClick()
        run(3f)
        compose.waitForIdle()
        // What its back says, with the reader as "You" and its number last.
        compose.onNodeWithContentDescription(words.all(answer.tiles.getValue(1))).assertExists()
        compose.onNodeWithContentDescription(laid.play).performSemanticsAction(SemanticsActions.SetProgress) { it(40f) }
        run(1f)
        compose.waitForIdle()
        val all = answer.tiles.getValue(1).order.size
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, laid.squares(placed = 40, count = all))).assertExists()
        compose.onNodeWithContentDescription(Copy.crews.page.openPuzzle).performClick()
        run(1f)
        assertEquals(listOf(1), opened)
    }

    @Test
    fun aRoomTheReaderWasNotIn_isNotOffered() {
        showFloor()
        compose.runOnUiThread { stage.takeUp(4) }
        run(3f)
        compose.waitForIdle()
        assertFalse(answer.tiles.getValue(5).open)
        compose.onAllNodesWithContentDescription(Copy.crews.page.openPuzzle).assertCountEquals(0)
        compose.onNodeWithContentDescription(laid.turn).assertExists()
    }

    @Test
    fun theTable_goesBackByOneAtATime_andItsJobsAreItsActions() {
        showFloor()
        val table = compose.onNodeWithContentDescription(laid.goBack)
        table.performSemanticsAction(SemanticsActions.SetProgress) { it(9f) }
        run(1f)
        compose.waitForIdle()
        assertEquals(9, world.shown)
        table.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, FloorWords.night(9, of = 10, newest = answer.tiles[9]).spoken))
        val actions = table.fetchSemanticsNode().config[SemanticsActions.CustomActions]
        assertEquals(listOf(laid.playAll), actions.map { it.label })
        compose.runOnUiThread { actions.single().action() }
        run(1f)
        assertTrue(world.crystal.isOnTable)
        val sound = compose.onNodeWithContentDescription(laid.sound)
        sound.performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        assertTrue(stage.sight.hasSound)
        sound.performSemanticsAction(SemanticsActions.OnClick)
    }

    @Test
    fun theCardSaysTheSameToWhoeverSeesIt_andTheWayBackSaysWhereTo() {
        for (scale in listOf(1f, 2f)) {
            showFloor(isSpoken = false, fontScale = scale)
            run(6f)
            compose.waitForIdle()
            compose.onNodeWithText(CrewWords.puzzle(answer.tiles.getValue(10).face)).assertExists()
            compose.onNodeWithContentDescription(laid.leave(name = "Sunday crew")).performClick()
            scenario?.close()
        }
        assertEquals(2, backs)
    }

    private fun back() {
        scenario!!.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        compose.waitForIdle()
    }

    // A puzzle they came for

    @Test
    fun aPuzzleTheyCameForIsTakenUpOnce_andBackIsTheWayTheyCame() {
        showFloor(isSpoken = false, takesUp = 4)
        run(3f)
        compose.waitForIdle()
        assertEquals(4, stage.sight.held)
        back()
        assertEquals(1, backs)
        // Put down it is a floor like any other, and nothing takes the puzzle up again.
        compose.runOnUiThread { stage.putBack() }
        run(3f)
        compose.runOnUiThread { stage.wanted = 4 }
        run(1f)
        assertNull(stage.sight.held)
        compose.runOnUiThread { stage.takeUp(4) }
        run(3f)
        compose.waitForIdle()
        back()
        assertEquals("down on to the floor first", 1, backs)
        run(3f)
        compose.waitForIdle()
        assertNull(stage.sight.held)
        back()
        assertEquals(2, backs)
    }

    @Test
    fun oneWhoseColoursHaveNotComeIsWaitedFor() {
        val late = FloorLaid.of(answer.stones, answer.tiles - 5)
        assertNull(late.placeOf("lab-4"))
        assertEquals(4, FloorLaid.of(answer.stones, answer.tiles).placeOf("lab-4"))
        showFloor(isSpoken = false, takesUp = 4, laid = late)
        run(1f)
        assertNull(stage.sight.held)
        compose.runOnUiThread { stage.lay(FloorLaid.of(answer.stones, answer.tiles), FloorFixture.chairs) }
        run(3f)
        assertEquals(4, stage.sight.held)
    }

    // A month

    /** Forty puzzles of a crew, over a month or two. */
    private val forty = FloorFixture.answer(40)
    private fun showForty(isSpoken: Boolean) {
        val floor = FloorLaid.of(forty.stones, forty.tiles, calendar = android.icu.util.Calendar.getInstance())
        months = FloorMonths.all(floor.months)
        show { FloorScreen(stage, floor, forty.tiles, words, FloorFixture.chairs, GridGround.STUDIO, name = "Sunday crew", onBack = {}, onOpen = {}, isSpoken = isSpoken) }
        compose.waitForIdle()
        assertTrue(months.size > 1)
    }
    private var months = emptyList<Int>()
    private fun isState(value: String) = SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, value)

    @Test
    fun heardAndNotSeen_theMonthsAreAValueToGoUpAndDown() {
        showForty(isSpoken = true)
        val row = compose.onNodeWithContentDescription(laid.month)
        row.assert(isState(laid.everyMonth))
        fun step(by: Int) {
            row.performSemanticsAction(SemanticsActions.SetProgress) { it(row.fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current + by) }
            run(0.5f)
            compose.waitForIdle()
        }
        val floor = FloorLaid.of(forty.stones, forty.tiles, calendar = android.icu.util.Calendar.getInstance())
        for (month in months.reversed()) {
            step(-1)
            assertEquals(month, world.rings.month)
            row.assert(isState("${FloorMonths.name(month)}. ${laid.shown(count = floor.months.count { it == month })}"))
        }
        repeat(months.size) { step(1) }
        run(1.5f)
        compose.waitForIdle()
        row.assert(isState(laid.everyMonth))
        assertEquals(0f, world.rings.down)
    }

    @Test
    fun whereEveryPuzzleIsOfOneMonth_thereIsNoneToChoose() {
        val three = FloorFixture.answer(3)
        val floor = FloorLaid.of(three.stones, three.tiles, calendar = android.icu.util.Calendar.getInstance())
        assertEquals(1, FloorMonths.all(floor.months).size)
        show { FloorScreen(stage, floor, three.tiles, words, FloorFixture.chairs, GridGround.STUDIO, name = "Sunday crew", onBack = {}, onOpen = {}, isSpoken = true) }
        compose.onNodeWithContentDescription(laid.goBack).assertExists()
        compose.onAllNodesWithContentDescription(laid.month).assertCountEquals(0)
    }

    @Test
    fun aLitMonthIsNamedAtTheTop_andTheFirstOneSeenIsRemembered() {
        val seen = RuntimeEnvironment.getApplication().getSharedPreferences("crossy.floor", android.content.Context.MODE_PRIVATE)
        showForty(isSpoken = false)
        assertTrue(world.rings.isNew)
        val name = FloorMonths.name(months.last())
        assertNull(stage.sight.month)
        compose.runOnUiThread { stage.show(month = months.last()) }
        run(0.5f)
        compose.waitForIdle()
        assertEquals(months.last(), stage.sight.month)
        compose.onNodeWithText(name, useUnmergedTree = true).assertExists()
        assertFalse(seen.getBoolean("monthSeen", false))
        compose.runOnUiThread { stage.show(month = null) }
        run(0.5f)
        assertNull(stage.sight.month)
        assertTrue(seen.getBoolean("monthSeen", false))
        assertFalse(world.rings.isNew)
        // Not for whoever is here a second time.
        val again = FloorStage(RuntimeEnvironment.getApplication(), draws = false)
        compose.runOnUiThread {
            again.dress(FloorLook(GridGround.STUDIO))
            again.lay(FloorLaid.of(forty.stones, forty.tiles), FloorFixture.chairs)
        }
        assertFalse(again.world!!.rings.isNew)
        again.close()
    }

    // Air hockey

    @Test
    fun overTheRink_thereIsTheScoreAndTheWayOut_andNothingElse() {
        for (scale in listOf(1f, 2f)) {
            showFloor(isSpoken = false, fontScale = scale)
            playHockey()
            val words = Copy.crews.hockey
            // The second time against whoever brought the mallets.
            compose.onNodeWithContentDescription("You 0, ", substring = true).assertExists()
            compose.onAllNodesWithContentDescription(laid.leave(name = "Sunday crew")).assertCountEquals(0)
            compose.onAllNodesWithText(CrewWords.puzzle(answer.tiles.getValue(10).face)).assertCountEquals(0)
            compose.onNodeWithContentDescription(words.leaveSpoken).assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp).performClick()
            run(1.5f)
            compose.waitForIdle()
            assertNull(world.hockey)
            compose.onNodeWithContentDescription(laid.leave(name = "Sunday crew")).assertExists()
            compose.onAllNodesWithContentDescription(words.leaveSpoken).assertCountEquals(0)
            scenario?.close()
        }
        assertEquals(0, backs)
    }

    @Test
    fun backLeavesTheRink_andNotWhileAHandIsOnTheMallet() {
        showFloor(isSpoken = false)
        playHockey()
        compose.runOnUiThread { stage.fingers.down(0, V2(200f, 780f), 1.0) }
        back()
        assertEquals(false, world.hockey?.isLeaving)
        compose.runOnUiThread { stage.fingers.up(0, 1.2) }
        back()
        assertEquals(true, world.hockey?.isLeaving)
        run(1.5f)
        compose.waitForIdle()
        assertEquals(0, backs)
        back()
        assertEquals(1, backs)
    }

    @Test
    fun theFarMalletIsAMenuOfTheCrewsAnimals_underTheWayEachPlays() {
        showFloor(isSpoken = false)
        playHockey()
        compose.onNodeWithContentDescription(Copy.crews.hockey.choose).performClick()
        compose.waitForIdle()
        // Ten puzzles have the four who play each in their own way.
        for (way in listOf(Copy.crews.hockey.steady, Copy.crews.hockey.keeper, Copy.crews.hockey.attacker, Copy.crews.hockey.banker)) compose.onNodeWithText(way).assertExists()
        compose.onNode(hasText("Tortoise") and SemanticsMatcher.expectValue(SemanticsProperties.Selected, true)).assertExists()
        compose.onNode(hasText("Hare") and SemanticsMatcher.expectValue(SemanticsProperties.Selected, false)).performClick()
        run(0.5f)
        compose.waitForIdle()
        compose.onNodeWithContentDescription("You 0, Hare 0").assertExists()
    }

    /** It cannot be played by ear, and says so, with the score and the way out to be heard. */
    @Test
    fun heardAndNotSeen_theRinkSaysThatItIsPlayedBySight() {
        showFloor(isSpoken = true)
        playHockey()
        compose.onNodeWithContentDescription(Copy.crews.hockey.spoken).assertExists()
        assertTrue("TalkBack" in Copy.crews.hockey.spoken)
        compose.onAllNodesWithContentDescription(laid.goBack).assertCountEquals(0)
        compose.onNode(hasContentDescription("You 0, Tortoise 0") and SemanticsMatcher.keyIsDefined(SemanticsProperties.LiveRegion)).assertExists()
        compose.onNodeWithContentDescription(Copy.crews.hockey.leaveSpoken).assertExists()
    }

    @Test
    fun theAppGoesAwayInTheMiddle_andTheMatchIsKept() {
        showFloor(isSpoken = false)
        playHockey()
        compose.runOnUiThread {
            var time = 1.0
            val glass = world.onScreen(world.crystal.at)
            stage.fingers.down(0, glass + V2(0f, 150f), time)
            for (y in 150 downTo -40 step 5) {
                time += 1.0 / 120
                stage.fingers.move(0, glass + V2(0f, y.toFloat()), time)
                world.step(1f / 120)
            }
            assertEquals(true, world.hockey?.match?.hasBegun)
        }
        assertNull(keeps.stopped("sun"))
        scenario!!.moveToState(Lifecycle.State.STARTED)
        assertEquals("closer", keeps.stopped("sun")?.kind)
        assertFalse(world.hockey!!.match.isHandDown)
        scenario!!.moveToState(Lifecycle.State.RESUMED)
        assertEquals("the rink is there still", true, world.hockey?.isUp)
    }

    /** This phone has no chip to draw with. It is never left with bare ground. */
    @Test
    fun aPhoneThatCannotDrawIt_hasTheListInItsPlace() {
        showFloor(isSpoken = false)
        compose.runOnUiThread { stage.sight.hasGivenUp = true }
        compose.waitForIdle()
        val tile = answer.tiles.getValue(10)
        compose.onNodeWithText(Copy.crews.page.together.title).assertExists()
        compose.onNode(hasText(CrewWords.puzzle(tile.face), substring = true) and SemanticsMatcher.keyIsDefined(SemanticsActions.OnClick)).performClick()
        assertEquals(listOf(10), opened)
    }
}
