// The per-device typing prefs store's round trip (personal-settings slice 1), run pure on the JVM
// (testProdDebugUnitTest): the persistence is behind the NavigationPrefsBackend port, so an in-memory
// fake stands in for SharedPreferences and no device is involved. What this pins: the Android
// defaults (skip filled, wrap to first blank, backspace into previous word on), the setters
// persist, a fresh store reads what a prior one wrote, and the mapping to BoardNavigation's plain
// prefs is faithful. Twin of the iOS NavigationSettingsStore's contract.

package crossy.app

import crossy.api.AuthProvider
import crossy.store.BoardNavigation
import crossy.ui.AccountProvider
import crossy.ui.BoardMarkStyle
import crossy.ui.SolvingPrefs
import crossy.ui.SwipeSensitivity
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class NavigationSettingsStoreTests {
    private class FakeBackend(
        val map: MutableMap<String, Boolean> = mutableMapOf(),
        val strings: MutableMap<String, String> = mutableMapOf(),
    ) : NavigationPrefsBackend {
        override fun getBoolean(key: String, default: Boolean): Boolean = map[key] ?: default
        override fun putBoolean(key: String, value: Boolean) {
            map[key] = value
        }

        override fun getString(key: String, default: String?): String? = strings[key] ?: default
        override fun putString(key: String, value: String) {
            strings[key] = value
        }
    }

    @Test
    fun defaults_areTheAndroidDefaults_backspaceIntoPreviousWordOn() {
        val store = NavigationSettingsStore(FakeBackend())
        assertTrue(store.skipFilledInWord)
        assertFalse(store.endOfWordIsNextClue)
        // Android defaults it on, as the NYT mobile player does (owner ruling 2026-12-05).
        assertTrue(store.backspaceIntoPreviousWord)
        assertEquals(
            BoardNavigation.NavigationPrefs.DEFAULT.copy(backspaceIntoPreviousWord = true),
            store.navigationPrefs,
        )
    }

    @Test
    fun setters_persistThroughTheBackend_andMapToNavigationPrefs() {
        val backend = FakeBackend()
        val store = NavigationSettingsStore(backend)

        store.updateSkipFilledInWord(false)
        store.updateEndOfWordIsNextClue(true)
        store.updateBackspaceIntoPreviousWord(false)

        assertFalse(store.skipFilledInWord)
        assertTrue(store.endOfWordIsNextClue)
        assertFalse(store.backspaceIntoPreviousWord)
        assertEquals(false, backend.map[NavigationSettingsStore.KEY_SKIP_FILLED])
        assertEquals(true, backend.map[NavigationSettingsStore.KEY_END_OF_WORD_NEXT_CLUE])
        assertEquals(false, backend.map[NavigationSettingsStore.KEY_BACKSPACE_INTO_PREVIOUS_WORD])

        assertEquals(
            BoardNavigation.NavigationPrefs(
                skipFilledInWord = false,
                endOfWord = BoardNavigation.EndOfWord.NEXT_CLUE,
                backspaceIntoPreviousWord = false,
            ),
            store.navigationPrefs,
        )
    }

    @Test
    fun roundTrip_aFreshStoreReadsWhatAPriorOneWrote() {
        val backend = FakeBackend()
        NavigationSettingsStore(backend).apply {
            updateSkipFilledInWord(false)
            updateEndOfWordIsNextClue(true)
            updateBackspaceIntoPreviousWord(false)
        }

        // A cold start over the same backend rehydrates the persisted values, not the defaults.
        val restored = NavigationSettingsStore(backend)
        assertFalse(restored.skipFilledInWord)
        assertTrue(restored.endOfWordIsNextClue)
        assertFalse(restored.backspaceIntoPreviousWord)
        assertEquals(BoardNavigation.EndOfWord.NEXT_CLUE, restored.navigationPrefs.endOfWord)
    }

    @Test
    fun plainGridIsOffUntilSomebodyTurnsItOn_andIsThisDevicesOwn() {
        val backend = FakeBackend()
        val store = NavigationSettingsStore(backend)
        assertFalse(store.plainGrid)
        store.updatePlainGrid(true)
        assertTrue(store.plainGrid)
        assertEquals(true, backend.map["board.plainGrid"])
        assertTrue(NavigationSettingsStore(backend).plainGrid)
    }

    @Test
    fun solvingPrefs_carryTheStoredValuesToTheSolvingPage_settingsUX() {
        // The Solving page renders plain SolvingPrefs mapped from this store (AAD-2). Each control's
        // value reaches the page, the Backspace switch included, and follows a write.
        val store = NavigationSettingsStore(FakeBackend())
        assertEquals(
            SolvingPrefs(
                skipFilledInWord = true,
                endOfWordIsNextClue = false,
                backspaceIntoPreviousWord = true,
                swipeSensitivity = SwipeSensitivity.STANDARD,
                outlinedMarks = false,
                spaceSwitchesDirection = false,
            ),
            store.solvingPrefs,
        )

        store.updateBackspaceIntoPreviousWord(false)
        store.updateSkipFilledInWord(false)
        store.updateEndOfWordIsNextClue(true)
        store.updateSwipeSensitivity(SwipeSensitivity.PRECISE)
        store.updateOutlinedMarks(true)
        store.updateSpaceSwitchesDirection(true)
        assertEquals(
            SolvingPrefs(
                skipFilledInWord = false,
                endOfWordIsNextClue = true,
                backspaceIntoPreviousWord = false,
                swipeSensitivity = SwipeSensitivity.PRECISE,
                outlinedMarks = true,
                spaceSwitchesDirection = true,
            ),
            store.solvingPrefs,
        )
    }

    @Test
    fun space_defaultsToClearAndAdvance_andTheSwitchPersistsUnderTheIosKey() {
        // Off by default everywhere (owner ruling 2026-12-15), stored under iOS's key name, and mapped
        // to the plain pref the room's keys read (space-switch-direction.json).
        val backend = FakeBackend()
        val store = NavigationSettingsStore(backend)
        assertFalse(store.spaceSwitchesDirection)
        assertEquals(BoardNavigation.Space.CLEAR_AND_ADVANCE, store.navigationPrefs.space)
        store.updateSpaceSwitchesDirection(true)
        assertEquals(true, backend.map["nav.spaceSwitchesDirection"])
        assertEquals(BoardNavigation.Space.SWITCH_DIRECTION, NavigationSettingsStore(backend).navigationPrefs.space)
    }

    @Test
    fun swipeSensitivity_defaultsToStandard_soTheSwipeGrammarIsUnchanged() {
        // An unset device keeps the pre-tuning swipe grammar (STANDARD), so the swipe tables stay pinned.
        val store = NavigationSettingsStore(FakeBackend())
        assertEquals(SwipeSensitivity.STANDARD, store.swipeSensitivity)
    }

    @Test
    fun swipeSensitivity_roundTripsThroughTheBackendAsItsCaseName() {
        val backend = FakeBackend()
        NavigationSettingsStore(backend).updateSwipeSensitivity(SwipeSensitivity.PRECISE)

        // Persisted as the raw enum case name under the pinned key.
        assertEquals("PRECISE", backend.strings[NavigationSettingsStore.KEY_SWIPE_SENSITIVITY])
        // A cold start over the same backend rehydrates the persisted case, not the default.
        assertEquals(SwipeSensitivity.PRECISE, NavigationSettingsStore(backend).swipeSensitivity)
    }

    @Test
    fun swipeSensitivity_anUnrecognizedStoredValueResolvesToStandard() {
        // A name no case matches (a downgrade wrote a case this build dropped) falls back to STANDARD.
        val backend = FakeBackend(
            strings = mutableMapOf(NavigationSettingsStore.KEY_SWIPE_SENSITIVITY to "BLAZING"),
        )
        assertEquals(SwipeSensitivity.STANDARD, NavigationSettingsStore(backend).swipeSensitivity)
    }

    @Test
    fun accountProvider_mapsEachProvider_andNullWhenNoMarkerSurvived_settingsCOPY() {
        assertEquals(AccountProvider.DISCORD, accountProvider(AuthProvider.DISCORD))
        assertEquals(AccountProvider.APPLE, accountProvider(AuthProvider.APPLE))
        assertEquals(AccountProvider.HISBAAN, accountProvider(AuthProvider.HISBAAN))
        assertEquals(AccountProvider.EMAIL, accountProvider(AuthProvider.EMAIL_OTP))
        // No marker survived a restore: the Account page reads "Signed in", never a misreported
        // provider.
        assertNull(accountProvider(null))
    }

    // The Board switch (design/settings/UX.md §Solving 3, apps/ios/DESIGN.md §2): per device, off by
    // default, so an untouched device draws the tint marks. Stored under the iOS key name.
    @Test
    fun outlinedMarks_defaultsOff_soTheBoardDrawsTheTint_settingsUX() {
        val store = NavigationSettingsStore(FakeBackend())
        assertFalse(store.outlinedMarks)
        assertEquals(BoardMarkStyle.TINT, store.boardMarkStyle)
    }

    @Test
    fun outlinedMarks_persistsAndRoundTrips_andTurnsTheBoardOutlined_settingsUX() {
        val backend = FakeBackend()
        val store = NavigationSettingsStore(backend)
        store.updateOutlinedMarks(true)

        assertTrue(store.outlinedMarks)
        assertEquals(BoardMarkStyle.OUTLINED, store.boardMarkStyle)
        assertEquals("board.outlinedMarks", NavigationSettingsStore.KEY_OUTLINED_MARKS)
        assertEquals(true, backend.map[NavigationSettingsStore.KEY_OUTLINED_MARKS])

        // A cold start over the same backend rehydrates the choice; turning it off sticks too.
        val restored = NavigationSettingsStore(backend)
        assertTrue(restored.outlinedMarks)
        restored.updateOutlinedMarks(false)
        assertFalse(NavigationSettingsStore(backend).outlinedMarks)
        assertEquals(BoardMarkStyle.TINT, NavigationSettingsStore(backend).boardMarkStyle)
    }

    // Make room for cross-references (design/solve/SALIENCE.md Y4): on by default, per device, read by
    // the room as plain data.
    @Test
    fun makesRoom_defaultsOn_andPersistsUnderItsKey_Y4() {
        val backend = FakeBackend()
        val store = NavigationSettingsStore(backend)
        assertTrue(store.makesRoom)

        store.update(store.solvingPrefs.copy(makesRoom = false))
        assertEquals(mapOf("board.makeRoom" to false), backend.map)
        assertFalse(NavigationSettingsStore(backend).makesRoom)
    }

    // Skip finished clues (owner ruling 2026-12-19): on by default everywhere, stored under the iOS
    // key name, and carried to the room's navigation prefs so Tab, Next clue and the clue swipes read
    // it (skip-finished-clues.json).
    @Test
    fun skipFinishedClues_defaultsOn_persistsUnderItsKey_andReachesTheRoom_skipFinishedClues() {
        val backend = FakeBackend()
        val store = NavigationSettingsStore(backend)
        assertTrue(store.skipFinishedClues)
        assertTrue(store.navigationPrefs.skipFinishedClues)
        assertTrue(store.solvingPrefs.skipFinishedClues)

        store.updateSkipFinishedClues(false)
        assertEquals("nav.skipFinishedClues", NavigationSettingsStore.KEY_SKIP_FINISHED_CLUES)
        assertEquals(false, backend.map[NavigationSettingsStore.KEY_SKIP_FINISHED_CLUES])
        assertFalse(store.navigationPrefs.skipFinishedClues)

        val restored = NavigationSettingsStore(backend)
        assertFalse(restored.skipFinishedClues)
        assertFalse(restored.navigationPrefs.skipFinishedClues)
    }

    @Test
    fun update_persistsOnlyWhatChanged_settingsManifest() {
        val backend = FakeBackend()
        val store = NavigationSettingsStore(backend)
        store.update(store.solvingPrefs.copy(skipFinishedClues = false, outlinedMarks = true))
        assertEquals(
            mapOf(NavigationSettingsStore.KEY_SKIP_FINISHED_CLUES to false, NavigationSettingsStore.KEY_OUTLINED_MARKS to true),
            backend.map,
        )
        assertTrue(backend.strings.isEmpty())
    }
}
