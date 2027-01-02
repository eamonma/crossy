// The clue list's column of numbers: every number whole on one line at every text size, every clue
// starting at the same place, and each number on its clue's first line.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Clue
import crossy.ui.copy.EnglishCopy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
// Real text measurement: the legacy shadows measure every string as next to nothing.
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ClueListNumbersTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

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

    @Test
    fun aNumberOfAnyLengthIsWhole_onOneLine_andEveryClueStartsAtTheSamePlace_atLargeText() {
        for (scale in listOf(1f, 1.3f, 1.5f, 2f)) {
            show(scale)
            for (number in NUMBERS) {
                val (laid, box) = laid("$number")
                assertEquals("$number at $scale", 1, laid.lineCount)
                assertTrue("$number at $scale: ${laid.multiParagraph.height} in $box", laid.multiParagraph.height <= box.height)
                assertTrue("$number at $scale", laid.multiParagraph.maxIntrinsicWidth <= box.width)
            }
            assertEquals("$scale", 1, NUMBERS.map { laid(clueOf(it)).second.left }.toSet().size)
        }
    }

    @Test
    fun atTheOrdinarySizeTheNumbersAndTheCluesHaveTheirPlaces() {
        show(1f)
        val numbers = NUMBERS.map { laid("$it") }
        val clues = NUMBERS.map { laid(clueOf(it)) }
        assertEquals(listOf(20f to 26f, 20f to 26f, 20f to 26f), numbers.map { (_, box) -> box.left to box.width })
        assertEquals(listOf(56f, 56f, 56f), clues.map { (_, box) -> box.left })
        fun lines(of: List<Pair<TextLayoutResult, Rect>>) = of.map { (laid, box) -> box.top + laid.firstBaseline }
        assertEquals(lines(clues), lines(numbers))
        assertEquals(listOf(50f, 50f), lines(numbers).zipWithNext { a, b -> b - a })
    }

    private fun show(fontScale: Float) {
        scenario?.close()
        // The phone's own setting: the list is a window of its own, which a density given to the page does not reach.
        RuntimeEnvironment.setFontScale(fontScale)
        val rows = ClueBrowser.completedRows(NUMBERS.map { Clue(it, clueOf(it), listOf(0)) }, isAcross = true, openNumber = null)
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CrossyTheme(GridGround.STUDIO) { ClueListSheet(rows, emptyList(), GridGround.STUDIO, onJump = {}, onDismiss = {}) }
            }
        }
        compose.waitForIdle()
        assertEquals(fontScale, laid("6").first.layoutInput.density.fontScale)
    }

    private fun laid(text: String): Pair<TextLayoutResult, Rect> {
        val node = compose.onNode(hasText(text), useUnmergedTree = true).fetchSemanticsNode()
        val laid = ArrayList<TextLayoutResult>().also { node.config[SemanticsActions.GetTextLayoutResult].action!!(it) }.single()
        return laid to Rect(node.positionInRoot.x, node.positionInRoot.y, node.positionInRoot.x + node.size.width, node.positionInRoot.y + node.size.height)
    }

    private companion object {
        val NUMBERS = listOf(6, 12, 104)
        fun clueOf(number: Int) = "Clue of $number".let { if (number == 12) "$it, which runs on" else it }
    }
}
