// The Solving page's Board section (design/settings/UX.md, "Board"): the picture of the board making room,
// then its switch, then Outline cursors and words. The page is the real one under Robolectric, pressed
// through its own semantics and read back as pixels on the test's clock.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.IdentityRoster
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.math.abs

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SettingsBoardSectionTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val prefs = mutableStateOf(SolvingPrefs.DEFAULT)

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(
            android.content.ComponentName(context, ComponentActivity::class.java),
        )
    }

    @After
    fun tearDown() {
        scenario?.close()
        animations(1f)
    }

    @Test
    fun theSwitchIsOnByDefault_andItsExplanationFollowsIt_settingsUX() {
        openPage()
        switch().performScrollTo().assertIsOn()
        compose.onNode(hasText(Copy.settings.solving.board.makeRoom.on, substring = true)).assertExists()
        switch().performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        switch().assertIsOff()
        assertFalse(prefs.value.makesRoom)
        compose.onNode(hasText(Copy.settings.solving.board.makeRoom.off, substring = true)).assertExists()
        assertEquals("nothing else changed", SolvingPrefs.DEFAULT.copy(makesRoom = false), prefs.value)
    }

    @Test
    fun replayIsTheSameButtonOverEachPicture_andUnderRemoveAnimationsThereIsNone_settingsUX() {
        openPage()
        val buttons = compose.onAllNodes(hasText(Copy.settings.solving.replay))
        buttons.assertCountEquals(3)
        val sizes = buttons.fetchSemanticsNodes().map { it.boundsInRoot.left to it.size }
        assertEquals("one place and one size", 1, sizes.toSet().size)
        animations(0f)
        openPage()
        compose.onNode(hasText(Copy.settings.solving.replay)).assertDoesNotExist()
    }

    @Test
    fun thePictureMovesWithTheSwitch_andTurnsRoundHalfway_settingsUX() {
        for (ground in listOf(GridGround.STUDIO, GridGround.OBSERVATORY)) {
            prefs.value = SolvingPrefs.DEFAULT
            openPicture(ground)
            val paint = MakeRoomPaint(ground, TINT.let(ground::rosterColor))
            val full = paint.named(MakeRoomFrame(true, 1f)).toColor()
            val light = paint.named(MakeRoomFrame(true, 0f)).toColor()
            assertColor(full, column())
            prefs.value = prefs.value.copy(makesRoom = false)
            step(130)
            val halfway = column()
            assertFalse(near(full, halfway) || near(light, halfway))
            prefs.value = prefs.value.copy(makesRoom = true)
            step(400)
            assertColor(full, column())
            prefs.value = prefs.value.copy(makesRoom = false)
            step(400)
            assertColor(light, column())
        }
    }

    @Test
    fun replayStartsBeforeTheClue_andEndsAtRest_settingsUX() {
        openPicture(GridGround.STUDIO)
        val rest = screen()
        compose.onNode(hasText(Copy.settings.solving.replay)).performSemanticsAction(SemanticsActions.OnClick)
        step(200)
        assertColor(GridGround.STUDIO.tokens.cell.toColor(), column())
        step(500)
        assertColor(MakeRoomPaint(GridGround.STUDIO, GridGround.STUDIO.rosterColor(TINT)).named(MakeRoomFrame(true, 0f)).toColor(), column())
        step(700)
        assertTrue("the picture at rest", rest.sameAs(screen()))
    }

    // --- Harness ---

    private fun switch() = compose.onNode(isToggleable() and hasText(Copy.settings.solving.board.makeRoom.title, substring = true))

    private fun animations(scale: Float) {
        val resolver = ApplicationProvider.getApplicationContext<android.app.Application>().contentResolver
        Settings.Global.putFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, scale)
    }

    private fun openPage() {
        launch {
            SettingsSolvingPage(
                prefs = prefs.value,
                onPrefsChange = { prefs.value = it },
                tint = GridGround.STUDIO.rosterColor(TINT),
                g = SettingsGround(GridGround.STUDIO),
                onBack = {},
            )
        }
    }

    private fun openPicture(ground: GridGround) {
        launch {
            Column {
                MakeRoomPicture(
                    on = prefs.value.makesRoom,
                    tint = ground.rosterColor(TINT),
                    reduceMotion = false,
                    g = SettingsGround(ground),
                    clock = { compose.mainClock.currentTime / 1000.0 },
                )
            }
        }
        compose.mainClock.autoAdvance = false
    }

    private fun launch(content: @androidx.compose.runtime.Composable () -> Unit) {
        scenario?.close()
        compose.mainClock.autoAdvance = true
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity { it.setContent { content() } }
        compose.waitForIdle()
    }

    private fun step(millis: Long) {
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(millis)
        compose.waitForIdle()
    }

    private fun screen(): Bitmap {
        var pixels: Bitmap? = null
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            pixels = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
        }
        return pixels!!
    }

    /** The named word's second square, which holds nothing but its fill: found from the picture's own
     *  proportions, centred across the page under the 48 dp that Replay takes. */
    private fun column(): Color {
        val b = screen()
        val density = b.width / 411.43f
        val width = 184f * 48f / 36f
        val unit = width / 184f * density
        val left = b.width / 2f - 92f * unit
        return Color(b.getPixel((left + (2f + 4.5f * 36f) * unit).toInt(), (48f * density + (24f + 1.5f * 36f) * unit).toInt()))
    }

    private fun near(a: Color, b: Color): Boolean {
        val (x, y) = a.toArgb() to b.toArgb()
        return listOf(16, 8, 0).all { abs((x shr it and 0xff) - (y shr it and 0xff)) <= 2 }
    }

    private fun assertColor(expected: Color, actual: Color) {
        if (!near(expected, actual))
            assertEquals(Integer.toHexString(expected.toArgb()), Integer.toHexString(actual.toArgb()))
    }

    private companion object {
        val TINT = IdentityRoster.cobalt
    }
}
