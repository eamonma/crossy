// The news as it stands on its strip: which headline is on, for how long, and that every one of them fits. How
// they are dealt is SlopNewsTests' (:slop).

package crossy.ui.slop

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.slop.SlopDeal
import crossy.slop.SlopNews
import crossy.slop.SlopSuit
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
class SlopNewsStripTests {
    @get:Rule val compose = createEmptyComposeRule()
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private var step by mutableStateOf(SlopSuit.WRITING)
    private var isAwake by mutableStateOf(true)
    private val writing = SlopNews.of(SlopSuit.WRITING, SlopDeal.seed("a1"))

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
        compose.mainClock.autoAdvance = false
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    private fun show(isStill: Boolean = false) {
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { it.setContent { SlopNewsStrip(step, "a1", isStill, isAwake, Modifier.fillMaxWidth()) } }
        pass(100)
    }

    private fun pass(milliseconds: Long) = compose.mainClock.advanceTimeBy(milliseconds)

    /** Something the strip is told, taken in. */
    private fun now(change: () -> Unit) {
        compose.runOnUiThread {
            change()
            Snapshot.sendApplyNotifications()
        }
        pass(100)
    }
    private val shown get() = compose.onNode(SemanticsMatcher.keyIsDefined(SlopNewsShown)).fetchSemanticsNode().config[SlopNewsShown]

    @Test
    fun oneHeadlineStandsAboutFiveSeconds_andThenTheNext() {
        show()
        for (line in writing.take(4)) {
            assertEquals(line, shown)
            pass(5_000)
            assertEquals(line, shown)
            pass(450)
        }
    }

    @Test
    fun theNextStep_opensWithItsChapter() {
        show()
        pass(6_000)
        now { step = SlopSuit.CHECKING }
        assertEquals(SlopNews.headline(SlopSuit.CHECKING, SlopDeal.seed("a1")), shown)
    }

    @Test
    fun onceThePuzzleIsReady_itsChapterStandsAlone() {
        step = SlopSuit.READY
        show()
        pass(30_000)
        assertEquals("Octopus clocks out eight times", shown)
    }

    @Test
    fun withLessMotion_thereIsOneHeadlineToAStep() {
        show(isStill = true)
        pass(30_000)
        assertEquals(writing[0], shown)
        now { step = SlopSuit.OVER }
        assertEquals("Octopus waves goodbye for some time", shown)
    }

    @Test
    fun whileNobodyCanSeeTheApp_theNewsStands() {
        show()
        pass(6_000)
        assertEquals(writing[1], shown)
        now { isAwake = false }
        pass(60_000)
        assertEquals(writing[1], shown)
        now { isAwake = true }
        pass(5_500)
        assertEquals(writing[2], shown)
    }

    /** With the poster's own letters, on phones 320 and 360 wide, at the usual text size and the largest. */
    @Test
    fun everyHeadlineIsWhole_onTheNarrowestPhone() {
        val type = SlopType.of(ApplicationProvider.getApplicationContext<android.app.Application>().assets)
        val all = (0u until 6u).flatMap { seed -> (SlopSuit.entries - SlopSuit.QUIET).flatMap { SlopNews.of(it, seed) } }.toSet()
        assertTrue(all.size > 180)
        for (phone in listOf(320f, 360f)) for (scale in listOf(1f, 2f)) {
            val letters = SlopNewsSizes.letters(scale)
            val tag = type.headline("SLOP") * letters * 0.72f + 22 + 2
            val room = phone - tag - 2 * SlopNewsSizes.SIDE
            for (line in all) {
                val size = SlopNewsSizes.fitted(letters, type.headline(line) * letters, room)
                assertTrue("$line is ${type.headline(line) * size} wide in $room", type.headline(line) * size <= room)
                assertTrue("$line is set at $size on $phone", size >= if (phone < 360) 11f else 12.5f)
            }
        }
    }
}
