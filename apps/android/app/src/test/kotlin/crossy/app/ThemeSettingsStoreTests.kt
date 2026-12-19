// The chosen theme's round trip (vectors/themes; Settings, Colors), pure on the JVM behind the same
// NavigationPrefsBackend port the typing prefs use. What this pins: an untouched device is Studio, a
// choice persists as the theme's id, a fresh store reads it back, and an id this build does not carry
// reads as Studio.

package crossy.app

import crossy.design.Theme
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Test

class ThemeSettingsStoreTests {
    private class FakeBackend(val strings: MutableMap<String, String> = mutableMapOf()) : NavigationPrefsBackend {
        override fun getBoolean(key: String, default: Boolean): Boolean = default
        override fun putBoolean(key: String, value: Boolean) = Unit
        override fun getString(key: String, default: String?): String? = strings[key] ?: default
        override fun putString(key: String, value: String) {
            strings[key] = value
        }
    }

    @Test
    fun anUntouchedDeviceIsStudio_ID6() {
        assertSame(Theme.studio, ThemeSettingsStore(FakeBackend()).theme)
    }

    @Test
    fun aChoicePersistsAsItsId_andAFreshStoreReadsItBack_ID6() {
        val backend = FakeBackend()
        val store = ThemeSettingsStore(backend)
        store.updateTheme(Theme.pink)
        assertSame(Theme.pink, store.theme)
        assertEquals("pink", backend.strings[ThemeSettingsStore.KEY_THEME])
        assertSame(Theme.pink, ThemeSettingsStore(backend).theme)
    }

    @Test
    fun anIdThisBuildDoesNotCarryReadsAsStudio_ID6() {
        val backend = FakeBackend(mutableMapOf(ThemeSettingsStore.KEY_THEME to "retired-look"))
        assertSame(Theme.studio, ThemeSettingsStore(backend).theme)
    }

    @Test
    fun theThemeLivesInTheSettingsFileTheTypingPrefsUse() {
        assertEquals("appearance.theme", ThemeSettingsStore.KEY_THEME)
        assertEquals(NavigationSettingsStore.PREFS_NAME, ThemeSettingsStore.PREFS_NAME)
    }
}
