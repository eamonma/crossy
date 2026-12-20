// Settings, Colours (vectors/themes; copy/settings.yaml settings.appearance; design/settings/UX.md):
// the root row names the theme painting now; the page leads with Light or dark, then a picker for the
// day and one for the night, each listing the themes that offer its mode (OLED by night only, the
// hidden pair only once unlocked), the one that applies first. Five taps on Crosstopher at the foot
// unlock the hidden pair; a long press on either offers to hide them again. Every choice is handed up
// the moment it is made. Robolectric drives Compose on the JVM.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.Theme
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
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

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SettingsColorsTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        // Reduced motion: Crosstopher holds still (no frame loop), so Compose can go idle between
        // steps. The swatches then arrive at once, which is also what reduced motion promises.
        android.provider.Settings.Global.putFloat(
            context.contentResolver,
            android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,
            0f,
        )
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
        assertEquals(Copy.settings.appearance.straw, Theme.straw.displayName)
        assertEquals(Copy.settings.appearance.umber, Theme.umber.displayName)
        assertEquals(Copy.settings.appearance.oled, Theme.oled.displayName)
    }

    @Test
    fun theRootsColoursRowNamesTheThemePaintingNow_ID6() {
        show(ThemeChoice(day = Theme.pink), route = null)
        compose.onNodeWithText(Copy.settings.appearance.palette).assertExists()
        compose.onNodeWithText(Copy.settings.appearance.pink).assertExists()
    }

    @Test
    fun thePageLeadsWithLightOrDark_andAModeTapAppliesAtOnce_ID6() {
        val colours = show(ThemeChoice(), route = SettingsRoute.COLORS)
        compose.onNodeWithText(Copy.settings.appearance.mode).assertExists()
        compose.onNode(hasText(Copy.settings.appearance.system) and isSelectable()).assertIsSelected()
        compose.onNode(hasText(Copy.settings.appearance.dark) and isSelectable()).performClick()
        compose.waitForIdle()
        assertEquals(AppearanceMode.DARK, colours.choice.mode)
        compose.onNodeWithText(Copy.settings.appearance.colorsFooter).assertExists()
    }

    @Test
    fun dayAndNightEachListTheirThemes_OLEDOnlyByNight_hiddenOnesAbsent_ID6() {
        show(ThemeChoice(), route = SettingsRoute.COLORS)
        compose.onNodeWithText(Copy.settings.appearance.day).assertExists()
        compose.onNodeWithText(Copy.settings.appearance.night).assertExists()
        for (id in listOf("studio", "pink")) {
            compose.onNodeWithTag("colours.day.$id").assertExists()
            compose.onNodeWithTag("colours.night.$id").assertExists()
        }
        compose.onNodeWithTag("colours.day.oled").assertDoesNotExist()
        compose.onNodeWithTag("colours.night.oled").assertExists()
        for (id in listOf("straw", "umber")) {
            compose.onNodeWithTag("colours.day.$id").assertDoesNotExist()
            compose.onNodeWithTag("colours.night.$id").assertDoesNotExist()
        }
        compose.onNodeWithTag("colours.day.studio").assertIsSelected()
        compose.onNodeWithTag("colours.day.pink").assertIsNotSelected()
    }

    @Test
    fun pinkByDayAndOLEDByNight_eachTapLandsInItsOwnMode_ID6() {
        val colours = show(ThemeChoice(), route = SettingsRoute.COLORS)
        compose.onNodeWithTag("colours.day.pink").performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("colours.night.oled").performScrollTo().performClick()
        compose.waitForIdle()
        assertEquals(ThemeChoice(day = Theme.pink, night = Theme.oled), colours.choice)
        compose.onNodeWithTag("colours.day.pink").assertIsSelected()
        compose.onNodeWithTag("colours.night.oled").assertIsSelected()
    }

    @Test
    fun withDarkSet_byNightLeads_otherwiseByDay_ID6() {
        show(ThemeChoice(mode = AppearanceMode.DARK), route = SettingsRoute.COLORS)
        val night = compose.onNodeWithText(Copy.settings.appearance.night).getUnclippedBoundsInRoot().top
        val day = compose.onNodeWithText(Copy.settings.appearance.day).getUnclippedBoundsInRoot().top
        assertTrue("night leads in Dark", night < day)
    }

    @Test
    fun withLightOrSystem_byDayLeads_ID6() {
        show(ThemeChoice(mode = AppearanceMode.LIGHT), route = SettingsRoute.COLORS)
        val night = compose.onNodeWithText(Copy.settings.appearance.night).getUnclippedBoundsInRoot().top
        val day = compose.onNodeWithText(Copy.settings.appearance.day).getUnclippedBoundsInRoot().top
        assertTrue("day leads in Light", day < night)
    }

    @Test
    fun fiveTapsOnCrosstopherBringTheHiddenPairIntoBothPickers_andTheFlagSticks_ID6() {
        val colours = show(ThemeChoice(), route = SettingsRoute.COLORS)
        val him = compose.onNode(hasContentDescription(Copy.settings.appearance.crosstopher) and hasClickAction())
        repeat(4) {
            him.performScrollTo().performClick()
            clock += 300
            compose.waitForIdle()
            compose.onNodeWithTag("colours.day.straw").assertDoesNotExist()
        }
        assertEquals(false, colours.choice.unlocked)
        him.performClick()
        compose.waitForIdle()
        assertEquals(true, colours.choice.unlocked)
        for (id in listOf("straw", "umber")) {
            compose.onNodeWithTag("colours.day.$id").assertExists()
            compose.onNodeWithTag("colours.night.$id").assertExists()
        }
    }

    @Test
    fun fourTapsAndAPauseDoNotCount_ID6() {
        val colours = show(ThemeChoice(), route = SettingsRoute.COLORS)
        val him = compose.onNode(hasContentDescription(Copy.settings.appearance.crosstopher) and hasClickAction())
        repeat(4) {
            him.performScrollTo().performClick()
            clock += 300
        }
        clock += 2_500
        him.performClick()
        compose.waitForIdle()
        assertEquals(false, colours.choice.unlocked)
        compose.onNodeWithTag("colours.day.straw").assertDoesNotExist()
    }

    @Test
    fun crosstophersLabelGivesNothingAway_ID6() {
        show(ThemeChoice(), route = SettingsRoute.COLORS)
        compose.onNode(hasContentDescription(Copy.settings.appearance.crosstopher) and hasClickAction())
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
            .assert(SemanticsMatcher.keyNotDefined(SemanticsActions.OnLongClick))
    }

    @Test
    fun longPressingAHiddenSwatchOffersToHideThePair_andHideDoes_ID6() {
        val colours = show(ThemeChoice(unlocked = true), route = SettingsRoute.COLORS)
        compose.onNodeWithTag("colours.day.straw").performScrollTo().performTouchInput { longClick() }
        compose.waitForIdle()
        compose.onNodeWithText(Copy.settings.appearance.hideHidden.title).assertExists()
        compose.onNodeWithText(Copy.settings.appearance.hideHidden.cancel).performClick()
        compose.waitForIdle()
        assertEquals(true, colours.choice.unlocked)
        compose.onNodeWithTag("colours.night.umber").performScrollTo().performTouchInput { longClick() }
        compose.waitForIdle()
        compose.onNodeWithText(Copy.settings.appearance.hideHidden.confirm).performClick()
        compose.waitForIdle()
        assertEquals(false, colours.choice.unlocked)
        compose.onNodeWithTag("colours.day.straw").assertDoesNotExist()
    }

    @Test
    fun aHiddenThemeStillChosenStaysListedWhereItApplies_ID6() {
        show(ThemeChoice(day = Theme.straw, unlocked = false), route = SettingsRoute.COLORS)
        compose.onNodeWithTag("colours.day.straw").assertIsSelected()
        compose.onNodeWithTag("colours.night.straw").assertDoesNotExist()
    }

    // --- Harness ---

    private var clock = 0L

    /** The root's store, in memory: every write lands in [choice] at once. */
    private class FakeColours(initial: ThemeChoice) : ColoursControl {
        override var choice by mutableStateOf(initial)
        override fun setMode(mode: AppearanceMode) { choice = choice.copy(mode = mode) }
        override fun setTheme(isDark: Boolean, theme: Theme) {
            choice = if (isDark) choice.copy(night = theme) else choice.copy(day = theme)
        }
        override fun setUnlocked(unlocked: Boolean) { choice = choice.copy(unlocked = unlocked) }
    }

    private fun show(choice: ThemeChoice, route: SettingsRoute?): FakeColours {
        val colours = FakeColours(choice)
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalCrossyTheme provides colours.choice.theme(isDark = colours.choice.mode == AppearanceMode.DARK)) {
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
                        colours = colours,
                        unlockClock = { clock },
                        initialRoute = route,
                    )
                }
            }
        }
        compose.waitForIdle()
        return colours
    }
}
