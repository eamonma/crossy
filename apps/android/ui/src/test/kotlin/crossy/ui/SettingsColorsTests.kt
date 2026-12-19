// Settings, Colors (vectors/themes; copy/settings.yaml settings.appearance): the root row names the
// current theme, and the page lists every Theme.all entry by name, the current one selected, the
// choice handed up the moment it is tapped. Robolectric drives Compose on the JVM.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.Theme
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SettingsColorsTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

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
    }

    @Test
    fun aThemesNameIsItsCopyKeysString_ID6() {
        assertEquals(Copy.settings.appearance.studio, Theme.studio.displayName)
        assertEquals(Copy.settings.appearance.pink, Theme.pink.displayName)
    }

    @Test
    fun theRootsColorsRowNamesTheCurrentTheme_ID6() {
        show(Theme.pink, route = null) {}
        compose.onNodeWithText(Copy.settings.appearance.palette).assertExists()
        compose.onNodeWithText(Copy.settings.appearance.pink).assertExists()
    }

    @Test
    fun theColorsPageListsEveryThemeWithTheCurrentOneSelected_ID6() {
        show(Theme.studio, route = SettingsRoute.COLORS) {}
        for (theme in Theme.all) compose.onNode(hasText(theme.displayName)).assertExists()
        compose.onNode(themeRow(Theme.studio)).assertIsSelected()
        compose.onNode(themeRow(Theme.pink)).assertIsNotSelected()
        compose.onNodeWithText(Copy.settings.appearance.colorsFooter).assertExists()
    }

    @Test
    fun tappingAThemeHandsItUpAtOnce_ID6() {
        val chosen = mutableListOf<Theme>()
        show(Theme.studio, route = SettingsRoute.COLORS) { chosen += it }
        compose.onNode(themeRow(Theme.pink)).performClick()
        compose.waitForIdle()
        assertEquals(listOf(Theme.pink), chosen)
    }

    // --- Harness ---

    /** A theme's row: its name on a selectable node (the row merges its swatch, name and check). */
    private fun themeRow(theme: Theme) = hasText(theme.displayName) and isSelectable()

    private fun show(current: Theme, route: SettingsRoute?, onThemeChange: (Theme) -> Unit) {
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalCrossyTheme provides current) {
                    SettingsScreen(
                        identity = AccountIdentity(
                            userId = "me",
                            displayName = "Ada",
                            provider = AccountProvider.DISCORD,
                            isGuest = false,
                        ),
                        solving = SolvingPrefs(
                            skipFilledInWord = true,
                            endOfWordIsNextClue = false,
                            backspaceIntoPreviousWord = true,
                            swipeSensitivity = SwipeSensitivity.STANDARD,
                            outlinedMarks = false,
                        ),
                        onSkipFilledChange = {},
                        onEndOfWordNextClueChange = {},
                        onBackspaceIntoPreviousWordChange = {},
                        onSwipeSensitivityChange = {},
                        onOutlinedMarksChange = {},
                        onSignOut = {},
                        onDone = {},
                        onThemeChange = onThemeChange,
                        initialRoute = route,
                    )
                }
            }
        }
        compose.waitForIdle()
    }
}
