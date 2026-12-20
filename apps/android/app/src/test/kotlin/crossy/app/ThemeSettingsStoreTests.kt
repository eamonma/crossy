// The colours' round trip (vectors/themes; Settings, Colours), pure on the JVM behind the same
// NavigationPrefsBackend port the typing prefs use. What this pins: an untouched device is System
// with Studio by day and by night, locked; each choice persists under its own key and a fresh store
// reads it back; a choice made before day and night were split reads as both; an unknown id, or one
// for a mode the theme does not offer, reads as Studio; and the unlock is a flag that sticks.

package crossy.app

import crossy.design.Theme
import crossy.ui.AppearanceMode
import crossy.ui.ThemeChoice
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ThemeSettingsStoreTests {
    private class FakeBackend(
        val strings: MutableMap<String, String> = mutableMapOf(),
        val booleans: MutableMap<String, Boolean> = mutableMapOf(),
    ) : NavigationPrefsBackend {
        override fun getBoolean(key: String, default: Boolean): Boolean = booleans[key] ?: default
        override fun putBoolean(key: String, value: Boolean) {
            booleans[key] = value
        }
        override fun getString(key: String, default: String?): String? = strings[key] ?: default
        override fun putString(key: String, value: String) {
            strings[key] = value
        }
    }

    @Test
    fun anUntouchedDeviceIsSystem_StudioByDayAndNight_locked_ID6() {
        assertEquals(ThemeChoice(), ThemeSettingsStore(FakeBackend()).choice)
        assertEquals(AppearanceMode.SYSTEM, ThemeChoice().mode)
        assertFalse(ThemeChoice().unlocked)
    }

    @Test
    fun eachChoicePersistsUnderItsOwnKey_andAFreshStoreReadsItBack_ID6() {
        val backend = FakeBackend()
        val store = ThemeSettingsStore(backend)
        store.setMode(AppearanceMode.DARK)
        store.setTheme(isDark = false, theme = Theme.pink)
        store.setTheme(isDark = true, theme = Theme.oled)
        assertEquals(ThemeChoice(AppearanceMode.DARK, day = Theme.pink, night = Theme.oled), store.choice)
        assertEquals("dark", backend.strings[ThemeSettingsStore.KEY_MODE])
        assertEquals("pink", backend.strings[ThemeSettingsStore.KEY_DAY])
        assertEquals("oled", backend.strings[ThemeSettingsStore.KEY_NIGHT])
        assertEquals(store.choice, ThemeSettingsStore(backend).choice)
    }

    @Test
    fun aChoiceMadeBeforeTheSplitReadsAsBoth_ID6() {
        val backend = FakeBackend(mutableMapOf(ThemeSettingsStore.KEY_THEME to "pink"))
        val choice = ThemeSettingsStore(backend).choice
        assertSame(Theme.pink, choice.day)
        assertSame(Theme.pink, choice.night)
    }

    @Test
    fun theSplitKeysWinOverTheOldOne_eachOnItsOwn_ID6() {
        val backend = FakeBackend(mutableMapOf(ThemeSettingsStore.KEY_THEME to "pink", ThemeSettingsStore.KEY_NIGHT to "oled"))
        val choice = ThemeSettingsStore(backend).choice
        assertSame(Theme.pink, choice.day)
        assertSame(Theme.oled, choice.night)
    }

    @Test
    fun anUnknownIdOrOneForAModeTheThemeDoesNotOfferReadsAsStudio_ID6() {
        val backend = FakeBackend(
            mutableMapOf(
                ThemeSettingsStore.KEY_DAY to "oled",
                ThemeSettingsStore.KEY_NIGHT to "retired-look",
                ThemeSettingsStore.KEY_MODE to "sepia",
            ),
        )
        assertEquals(ThemeChoice(), ThemeSettingsStore(backend).choice)
        // The old single key behaves the same: OLED by night only.
        val old = ThemeSettingsStore(FakeBackend(mutableMapOf(ThemeSettingsStore.KEY_THEME to "oled"))).choice
        assertSame(Theme.studio, old.day)
        assertSame(Theme.oled, old.night)
    }

    @Test
    fun theUnlockIsAFlagThatSticks_andAHiddenThemeChosenStillPaints_ID6() {
        val backend = FakeBackend()
        val store = ThemeSettingsStore(backend)
        store.setUnlocked(true)
        store.setTheme(isDark = false, theme = Theme.straw)
        assertTrue(backend.booleans.getValue(ThemeSettingsStore.KEY_UNLOCKED))
        assertTrue(ThemeSettingsStore(backend).choice.unlocked)
        store.setUnlocked(false)
        val fresh = ThemeSettingsStore(backend).choice
        assertFalse(fresh.unlocked)
        assertSame(Theme.straw, fresh.day)
    }

    @Test
    fun theColoursLiveInTheSettingsFileTheTypingPrefsUse() {
        assertEquals("appearance.theme", ThemeSettingsStore.KEY_THEME)
        assertEquals(NavigationSettingsStore.PREFS_NAME, ThemeSettingsStore.PREFS_NAME)
    }
}
