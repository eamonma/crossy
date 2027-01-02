// The name of a puzzle and the words of an invitation, beside a button that grows with the text: measured on a small phone and a
// large one, at the normal size, a larger one and the largest. Robolectric measures with the real fonts.

package crossy.ui.crews

import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.crews.InvitationToast
import crossy.design.Theme
import crossy.protocol.PuzzleFeatures
import crossy.protocol.PuzzleSummary
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.LibraryPuzzleCard
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.currentGround
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class NamesAtLargeTextTests {
    @get:Rule val compose = createEmptyComposeRule()
    private val scope = CoroutineScope(Dispatchers.Main)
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
        scope.cancel()
    }

    private fun onPhones(check: (name: String, width: Int, text: Float) -> Unit) {
        for (width in listOf(360, 411)) for (text in listOf(1f, 1.3f, 2f)) {
            RuntimeEnvironment.setQualifiers("w${width}dp-h780dp-320dpi")
            RuntimeEnvironment.setFontScale(text)
            check("$width wide, text at $text", width, text)
        }
    }

    private fun show(content: @Composable () -> Unit) {
        scenario?.close()
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { it.setContent { CrossyTheme(GridGround(Theme.studio, isDark = false)) { content() } } }
        compose.waitForIdle()
    }

    private fun SemanticsNodeInteraction.isCut(): Boolean {
        val found = mutableListOf<TextLayoutResult>()
        fetchSemanticsNode().config[SemanticsActions.GetTextLayoutResult].action!!(found)
        return found.single().run { (0 until lineCount).any(::isLineEllipsized) }
    }
    private val SemanticsNodeInteraction.at: Rect get() = fetchSemanticsNode().boundsInRoot

    @Test
    fun aPuzzlesNameIsWhole_andTheButtonGoesUnderItWhereTheTwoDoNotFit() = onPhones { phone, _, text ->
        val puzzle = PuzzleSummary("p", "2026-12-20T20:00:00.000Z", 15, 15, PuzzleFeatures(false, false, false), "Tuesday Themeless", "Lab Constructor", emptyList())
        for (starting in listOf(false, true)) {
            show { Column(Modifier.padding(horizontal = 16.dp)) { LibraryPuzzleCard(puzzle, currentGround(), starting, failure = null, onStart = {}) } }
            val (name, author) = listOf("Tuesday Themeless", "Lab Constructor").map { compose.onNodeWithText(it, useUnmergedTree = true) }
            assertFalse("$phone: ${name.at}", name.isCut())
            if (text > 1.5f) assertFalse("$phone: ${author.at}", author.isCut())
            val button = compose.onNodeWithContentDescription(Copy.puzzles.startLabel(title = "Tuesday Themeless")).at
            assertFalse("$phone: the button is over the name", button.overlaps(name.at) || button.overlaps(author.at))
            // As it was, where there was room.
            assertEquals(phone, text < 1.5f && !(text > 1f && phone.startsWith("360")), button.center.y < author.at.bottom)
        }
    }

    @Test
    fun anInvitationsWordsAreWhole_withEachOfItsButtonsInSight() = onPhones { phone, width, _ ->
        val server = CrewsStandIn()
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew()))
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.puzzle("p1"))))
        val crews = CrewsModel(server, scope)
        show { Column { CrewBanner(crews) } }
        scenario!!.onActivity {
            crews.stand(CrewsScreen.Elsewhere(CrewsScreen.PUZZLES, covered = false))
            crews.account("priya", listOf("crews"))
            crews.inFront(true)
            scope.launch { crews.online() }
        }
        shadowOf(Looper.getMainLooper()).idle()
        compose.waitForIdle()
        assertEquals("$phone: the banner is up", InvitationToast.One("p1"), crews.placement?.toast)
        for (words in listOf("Maya Lindqvist started Loose Change", "Sunday crew")) {
            assertFalse("$phone: $words", compose.onNodeWithText(words, useUnmergedTree = true).isCut())
        }
        val said = compose.onNodeWithText("Maya Lindqvist started Loose Change", useUnmergedTree = true).at
        val join = compose.onNodeWithText(Copy.rooms.join, useUnmergedTree = true).at
        val aside = compose.onNodeWithContentDescription(Copy.crews.waiting.putAside).at
        val edge = width * compose.density.density
        for (button in listOf(join, aside)) assertTrue("$phone: $button", button.right <= edge && button.width > 0 && !button.overlaps(said))
    }
}
