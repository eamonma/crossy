// EndgameNameStack laid out by Compose: a row while it fits at full size, else one name to a line at
// full size, and a name wider than the line wraps. Never shrunk, never cut short. The worst case is
// six people with long names on a small phone (the lab's `long` room). Robolectric lays out on the JVM.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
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
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
// Real text measurement: the legacy shadows measure every string as next to nothing.
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class EndgameNameStackLayoutTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(
            android.content.ComponentName(context, ComponentActivity::class.java),
        )
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    // Blocks of a known size stand in for names: the decision and the placing, free of any font.

    @Test
    fun threeNarrowNames_oneRow() {
        val s = size(335.dp) { blocks(listOf(60.dp, 40.dp, 50.dp)) }
        assertEquals(20f, s.height.value, 0.5f)
        assertEquals(60f + 40f + 50f + 2 * 16f, s.width.value, 0.5f)
    }

    @Test
    fun aRowAPointTooWide_stacksOneToALine() {
        val s = size(181.dp) { blocks(listOf(60.dp, 40.dp, 50.dp)) }
        assertEquals(3 * 20f + 2 * 4f, s.height.value, 0.5f)
        assertEquals(60f, s.width.value, 0.5f)
    }

    @Test
    fun aWideLineKeepsTheRow() {
        val s = size(400.dp) { blocks(List(6) { 50.dp }) }
        assertEquals(20f, s.height.value, 0.5f)
    }

    // Real names, at the reveal's size.

    @Test
    fun sixLongNamesOnASmallPhone_stackOneToALine_atFullSize() {
        // A small phone's band: 360 less 20 each side.
        val band = 320.dp
        val one = size(2000.dp) { name("Mara") }.height
        val widths = SIX.map { size(2000.dp) { name(it) }.width }
        val s = size(band) { names(SIX) }
        assertTrue("never wider than the band", s.width <= band + 0.5.dp)
        // Every name at full size on its own line, and one wider than the band on two: nothing scaled
        // down to squeeze in, nothing cut short.
        val lines = widths.size + widths.count { it > band }
        assertTrue("the premise: six names make more than one line", lines >= 6)
        assertEquals((one * lines + 4.dp * 5).value, s.height.value, 2f)
    }

    @Test
    fun aNameTooLongForTheLine_wraps_neverElides() {
        val name = "Maximiliana Oyelaran-Whitcombe"
        val alone = size(2000.dp) { name(name) }
        assertTrue("the premise: one line is too wide", alone.width > 160.dp)
        val s = size(160.dp) { names(listOf(name)) }
        assertTrue(s.width <= 160.5.dp)
        assertTrue("it wraps", s.height >= alone.height * 2 - 1.dp)
    }

    @Test
    fun threeShortNames_oneRow_atFullSize() {
        val one = size(2000.dp) { name("Mara") }
        val s = size(335.dp) { names(listOf("Mara", "Ivo", "Sena")) }
        assertEquals(one.height.value, s.height.value, 1f)
    }

    // --- Harness ---

    @Composable
    private fun blocks(widths: List<Dp>) = EndgameNameStack(spacing = 16.dp, lineSpacing = 4.dp, modifier = Modifier.testTag(TAG)) {
        for (w in widths) Box(Modifier.size(w, 20.dp))
    }

    @Composable
    private fun names(names: List<String>) = EndgameNameStack(spacing = 16.dp, lineSpacing = 4.dp, modifier = Modifier.testTag(TAG)) {
        for (n in names) Text(n, style = STYLE)
    }

    @Composable
    private fun name(text: String) = Text(text, style = STYLE, softWrap = false, modifier = Modifier.testTag(TAG))

    /** The laid-out size of [content] offered [width]. */
    private fun size(width: Dp, content: @Composable () -> Unit): DpSize {
        scenario?.close()
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                // Offered exactly [width], whatever the screen's: a name alone is measured at its full length.
                Box(Modifier.requiredWidth(width), contentAlignment = Alignment.TopStart) { content() }
            }
        }
        compose.waitForIdle()
        val b = compose.onNodeWithTag(TAG).getBoundsInRoot()
        return DpSize(b.right - b.left, b.bottom - b.top)
    }

    private companion object {
        const val TAG = "names"
        val STYLE = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
        val SIX = listOf(
            "Maximiliana Oyelaran-Whitcombe", "Bartholomew Featherstonehaugh",
            "Anastasiya Villalobos-Okonkwo", "Christabel Adeyemi-Lindqvist", "Guinevere Montgomery-Achebe",
            "Leopoldina Szczepanowska-Reyes",
        )
    }
}
