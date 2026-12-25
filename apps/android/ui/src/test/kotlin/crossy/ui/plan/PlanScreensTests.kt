// The plan as it is read and pressed: the section in Settings, the card over the tabs, and the drawn name.
// What each says is PlanWordsTests'. Robolectric drives Compose on the JVM.

package crossy.ui.plan

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.Theme
import crossy.protocol.Plan
import crossy.protocol.Usage
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.SettingsGround
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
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
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h914dp-420dpi")
class PlanScreensTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val server = PlanStandIn()
    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val opened = ArrayList<String>()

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

    private fun show(answer: Usage?, fontScale: Float = 1f, content: @Composable (PlanModel) -> Unit) {
        server.answer = answer
        val model = PlanModel(server, scope)
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { activity ->
            model.inFront(true)
            model.account("mara", listOf("slop"), isGuest = false)
            activity.setContent {
                val density = LocalDensity.current
                CompositionLocalProvider(LocalDensity provides Density(density.density, fontScale)) {
                    CrossyTheme(GridGround(Theme.studio, isDark = false)) { content(model) }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun showSection(answer: Usage?, fontScale: Float = 1f, whyNot: String? = null) = show(answer, fontScale) { model ->
        Column(Modifier.verticalScroll(rememberScrollState())) {
            PlanSection(PlanOnSettings(model) { opened += it; whyNot }, SettingsGround(GridGround(Theme.studio, isDark = false)))
        }
    }

    private fun showCard(answer: Usage?, fontScale: Float = 1f) = show(answer, fontScale) { model ->
        PlanCard(model, stands = true, onPuzzles = { opened += "puzzles" })
    }

    // MARK: Settings

    @Test
    fun aPuzzleSaysItsNameAndOpens() {
        showSection(PlanMade.usage(left = 3, puzzles = PlanMade.puzzles(1)))
        compose.onNodeWithContentDescription(Copy.plan.name.deluxe).assertIsDisplayed()
        compose.onNode(hasText(Copy.plan.left(count = 3)) and hasText("5 a day")).assertIsDisplayed()
        compose.onNodeWithContentDescription(Copy.plan.openPuzzle(title = "Puzzle 0")).performClick()
        assertEquals(listOf("g0"), opened)
    }

    @Test
    fun aRoomThatDoesNotOpenSaysWhy() {
        showSection(PlanMade.usage(Plan.FREE, puzzles = PlanMade.puzzles(1)), whyNot = "No network.")
        compose.onNodeWithText(Copy.plan.name.free).assertIsDisplayed()
        compose.onNodeWithContentDescription(Copy.plan.openPuzzle(title = "Puzzle 0")).performClick()
        compose.onNodeWithText("No network.").assertIsDisplayed()
    }

    @Test
    fun readingThePlanClosesTheCard_PROTOCOL12f() {
        showSection(PlanMade.usage(card = true))
        assertEquals(1, server.closings)
    }

    @Test
    fun aPlanThatDidNotLoadIsAskedForAgain() {
        showSection(null)
        compose.onNodeWithText(Copy.plan.loadFailed).assertIsDisplayed()
        server.answer = PlanMade.usage(Plan.FREE)
        compose.onNodeWithText(Copy.plan.retry).performClick()
        compose.onNodeWithText(Copy.plan.name.free).assertIsDisplayed()
    }

    // MARK: The card

    private fun card() = compose.onNode(hasContentDescription(Copy.plan.now, substring = true))

    /** One thing to a screen reader, with what is in the plan and what pressing the card does. */
    @Test
    fun theCardIsReadWhole_andLeadsToPuzzles() {
        showCard(PlanMade.usage(card = true))
        val node = card().assertIsDisplayed().fetchSemanticsNode()
        assertTrue(node.config[androidx.compose.ui.semantics.SemanticsProperties.ContentDescription].single().endsWith("5 Slop puzzles a day"))
        val press = node.config.getOrNull(SemanticsActions.OnClick)!!
        assertEquals("Go to Puzzles", press.label)
        compose.runOnUiThread { press.action!!() }
        compose.waitForIdle()
        assertEquals(listOf("puzzles"), opened)
        assertEquals(1, server.closings)
        card().assertDoesNotExist()
    }

    @Test
    fun theCardIsClosedByItsCross_atTheLargestTextToo() {
        showCard(PlanMade.usage(card = true), fontScale = 2f)
        compose.onNodeWithContentDescription(Copy.plan.close).performClick()
        compose.waitForIdle()
        card().assertDoesNotExist()
        assertEquals(emptyList<String>(), opened)
        assertEquals(1, server.closings)
    }

    @Test
    fun theCardGoesWhenPulledDown() {
        showCard(PlanMade.usage(card = true))
        card().performTouchInput { swipeDown(startY = 10f, endY = 700f) }
        compose.waitForIdle()
        card().assertDoesNotExist()
        assertEquals(1, server.closings)
    }

    // MARK: The drawing

    /** Points on and off the pen's line, one or two to a letter, from the web's paths. */
    @Test
    fun theLettersAreTheWebs() {
        val page = Bitmap.createBitmap(233, 55, Bitmap.Config.ARGB_8888)
        val pen = Paint().apply {
            style = Paint.Style.STROKE
            strokeWidth = DeluxeLetters.PEN
            color = android.graphics.Color.BLACK
        }
        Canvas(page).drawPath(DeluxeLetters.line.asAndroidPath(), pen)
        fun ink(x: Int, y: Int) = android.graphics.Color.alpha(page.getPixel(x, y))
        for ((x, y) in listOf(
            5 to 34, 21 to 18, 21 to 50, 37 to 3, 37 to 34, 52 to 34, 68 to 34, 68 to 18, 68 to 50, 99 to 27, 114 to 20,
            130 to 50, 146 to 50, 171 to 34, 160 to 19, 182 to 49, 196 to 34, 212 to 50, 212 to 34,
        )) assertTrue("$x, $y", ink(x, y) > 200)
        // The insides of the bowls, over the u, between the arms of the x, and the open mouths of the two e.
        for ((x, y) in listOf(21 to 34, 68 to 26, 130 to 20, 171 to 5, 157 to 34, 185 to 34, 84 to 41, 228 to 41)) {
            assertTrue("$x, $y", ink(x, y) < 55)
        }
    }

    /** Written from the d on, and nothing before the pen sets off. */
    @Test
    fun theNameIsWrittenFromItsFirstLetter() {
        assertTrue(DeluxeLetters.written(0f).getBounds().width <= 0f)
        assertTrue(DeluxeLetters.written(0.2f).getBounds().right < 52f)
        assertEquals(DeluxeLetters.line.getBounds().right, DeluxeLetters.written(0.999f).getBounds().right, 0.5f)
    }
}
