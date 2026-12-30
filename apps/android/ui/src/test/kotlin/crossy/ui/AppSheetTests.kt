// The status bar over a sheet: dark on light paper from when the sheet is under it, whatever mode the phone is in.
// Shown on a phone in dark mode with the app on a light theme, and the other way round.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.Theme
import java.io.File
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
import org.robolectric.shadows.ShadowDialog

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
class AppSheetTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    @Test
    fun theIconsFollowWhatIsUnderThem() {
        val bar = 48
        for (page in listOf(true, false)) for (paper in listOf(true, false)) {
            assertEquals(page, SheetIcons.areDark(null, bar, isLightPaper = paper, onPage = page))
            assertEquals(page, SheetIcons.areDark(900f, bar, isLightPaper = paper, onPage = page))
            assertEquals(page, SheetIcons.areDark(40f, bar, isLightPaper = paper, onPage = page))
            assertEquals(paper, SheetIcons.areDark(0f, bar, isLightPaper = paper, onPage = page))
        }
    }

    @Test
    @Config(qualifiers = "+night")
    fun aLightSheetThatFillsTheScreen_hasDarkIcons_onAPhoneInDarkMode() {
        assertTrue(iconsAreDark(GridGround.STUDIO))
        assertTrue(everyGround().filter { !it.isDark }.all(::iconsAreDark))
    }

    @Test
    fun aDarkSheetThatFillsTheScreen_hasLightIcons_onAPhoneInLightMode() {
        assertFalse(iconsAreDark(GridGround.OBSERVATORY))
        assertTrue(everyGround().filter { it.isDark }.none(::iconsAreDark))
    }

    /** A sheet of Material's own takes its icons from the phone's mode, so there is one place that makes one. */
    @Test
    fun everySheetIsTheAppsOwn() {
        val others = listOf("src/main", "../app/src/main").flatMap { File(it).walkTopDown().filter { f -> f.extension == "kt" } }
            .filter { it.name != "AppSheet.kt" && "ModalBottomSheet(" in it.readText() }
        assertEquals(emptyList<String>(), others.map { it.name })
    }

    private fun everyGround() = listOf(false, true).flatMap { isDark -> Theme.all.filter { it.offers(isDark) }.map { GridGround(it, isDark) } }

    private fun iconsAreDark(ground: GridGround): Boolean {
        scenario?.close()
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            // The page has them the other way, so that what is read here is the sheet's.
            WindowCompat.getInsetsController(it.window, it.window.decorView).isAppearanceLightStatusBars = ground.isDark
            it.setContent { CrossyTheme(ground) { AppSheet(ground, onDismiss = {}) { Box(Modifier.fillMaxWidth().height(2_000.dp)) } } }
        }
        compose.waitForIdle()
        val window = ShadowDialog.getLatestDialog().window!!
        return WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars
    }
}
