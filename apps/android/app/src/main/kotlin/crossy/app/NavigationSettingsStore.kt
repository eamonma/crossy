// The per-device typing preferences, persisted in SharedPreferences (personal-settings slice 1),
// the Android twin of iOS NavigationSettingsStore. Client-local and off the wire entirely: these
// knobs shape only where this device's cursor lands after a keystroke, so they never touch the
// shared board (INV-6 is unaffected; nothing here is a game mutation).
//
// Persistence is a platform concern, so the store lives here in :app over plain SharedPreferences
// (not secret material, so no Keystore) behind a small backend port (AAD-2): production wraps
// SharedPreferences, tests inject an in-memory map, so the round trip and the default resolution are
// verifiable pure on the JVM. The store maps its booleans to BoardNavigation's plain prefs, never to
// an engine type. The Android defaults: skip filled cells, wrap to the word's first blank, and
// Backspace on an empty first square moves into the previous word (on, as on the NYT mobile
// player; owner ruling 2026-12-05).
//
// Android's shell is single-screen (one `when(screen)`), so Settings and an open room never compose
// at once; each host reads the persisted store on entry, so a change made in Settings is honored the
// next time the room composes. The Compose state makes a live in-place read correct too, for a future
// shell where the two coexist.

package crossy.app

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import crossy.store.BoardNavigation
import crossy.ui.BoardMarkStyle
import crossy.ui.SolvingPrefs
import crossy.ui.SwipeSensitivity

/** The persistence seam (AAD-2): the store reads and writes its prefs through this, so its logic is
 *  exercised against an in-memory fake with no Android framework. Booleans for the two typing knobs,
 *  and a raw string for the swipe sensitivity (stored as its enum case name, resolved by the store). */
interface NavigationPrefsBackend {
    fun getBoolean(key: String, default: Boolean): Boolean
    fun putBoolean(key: String, value: Boolean)
    fun getString(key: String, default: String?): String?
    fun putString(key: String, value: String)
}

/** The production backend: plain SharedPreferences, applied asynchronously (nothing here gates a
 *  frame). */
class SharedPrefsNavigationBackend(private val prefs: SharedPreferences) : NavigationPrefsBackend {
    override fun getBoolean(key: String, default: Boolean): Boolean = prefs.getBoolean(key, default)
    override fun putBoolean(key: String, value: Boolean) {
        prefs.edit().putBoolean(key, value).apply()
    }

    override fun getString(key: String, default: String?): String? = prefs.getString(key, default)
    override fun putString(key: String, value: String) {
        prefs.edit().putString(key, value).apply()
    }
}

class NavigationSettingsStore(private val backend: NavigationPrefsBackend) {
    /** On (the NYT default, and the pre-slice behavior): typing advances past already-filled cells to
     *  the next blank inside the word. Off: advance to the immediately next cell regardless of fill. */
    var skipFilledInWord by mutableStateOf(backend.getBoolean(KEY_SKIP_FILLED, true))
        private set

    /** True selects "move to the next clue" the moment the word fills; false (the pre-slice default)
     *  keeps the wrap-to-first-blank behavior. Stored as the boolean the picker toggles, mapped to
     *  `EndOfWord` at the boundary. */
    var endOfWordIsNextClue by mutableStateOf(backend.getBoolean(KEY_END_OF_WORD_NEXT_CLUE, false))
        private set

    /** On (the Android default, as on the NYT mobile player): Backspace on an empty first square
     *  moves to the end of the previous clue and clears that square. Off: Backspace stops at the
     *  start of the word (owner ruling 2026-12-05). The Solving page's Backspace switch writes it. */
    var backspaceIntoPreviousWord by mutableStateOf(backend.getBoolean(KEY_BACKSPACE_INTO_PREVIOUS_WORD, true))
        private set

    fun updateSkipFilledInWord(value: Boolean) {
        skipFilledInWord = value
        backend.putBoolean(KEY_SKIP_FILLED, value)
    }

    fun updateEndOfWordIsNextClue(value: Boolean) {
        endOfWordIsNextClue = value
        backend.putBoolean(KEY_END_OF_WORD_NEXT_CLUE, value)
    }

    fun updateBackspaceIntoPreviousWord(value: Boolean) {
        backspaceIntoPreviousWord = value
        backend.putBoolean(KEY_BACKSPACE_INTO_PREVIOUS_WORD, value)
    }

    /** Off (the default everywhere): Space clears the square and moves on. On: Space switches between
     *  across and down in place (owner ruling 2026-12-15). Only a hardware keyboard has a Space key.
     *  The Solving page's Space switch writes it. */
    var spaceSwitchesDirection by mutableStateOf(backend.getBoolean(KEY_SPACE_SWITCHES_DIRECTION, false))
        private set

    fun updateSpaceSwitchesDirection(value: Boolean) {
        spaceSwitchesDirection = value
        backend.putBoolean(KEY_SPACE_SWITCHES_DIRECTION, value)
    }

    /** How readily a grid swipe turns the page (personal-settings; twin of iOS swipeSensitivity).
     *  Persisted as the enum case name; an absent or unrecognized stored value resolves to STANDARD,
     *  so an untouched device keeps the pre-tuning swipe grammar and the swipe tables stay pinned. */
    var swipeSensitivity by mutableStateOf(
        resolveSwipeSensitivity(backend.getString(KEY_SWIPE_SENSITIVITY, null)),
    )
        private set

    fun updateSwipeSensitivity(value: SwipeSensitivity) {
        swipeSensitivity = value
        backend.putString(KEY_SWIPE_SENSITIVITY, value.name)
    }

    /** The Board switch (design/settings/UX.md §Solving 3; twin of iOS `board.outlinedMarks`): outline
     *  cursors and words instead of tinting them. Per device, off by default, so an untouched device
     *  draws the tint marks (owner ruling 2026-12-05). */
    var outlinedMarks by mutableStateOf(backend.getBoolean(KEY_OUTLINED_MARKS, false))
        private set

    fun updateOutlinedMarks(value: Boolean) {
        outlinedMarks = value
        backend.putBoolean(KEY_OUTLINED_MARKS, value)
    }

    /** The mark style the board draws for the stored switch (BoardMarkStyle.of), handed to the room as
     *  plain data. */
    val boardMarkStyle: BoardMarkStyle
        get() = BoardMarkStyle.of(outlinedMarks)

    /** The store's prefs re-expressed for the navigation layer (BoardNavigation owns the plain type;
     *  AD-2 keeps the engine's out of these upper layers). */
    val navigationPrefs: BoardNavigation.NavigationPrefs
        get() = BoardNavigation.NavigationPrefs(
            skipFilledInWord = skipFilledInWord,
            endOfWord = if (endOfWordIsNextClue) {
                BoardNavigation.EndOfWord.NEXT_CLUE
            } else {
                BoardNavigation.EndOfWord.FIRST_BLANK
            },
            backspaceIntoPreviousWord = backspaceIntoPreviousWord,
            space = if (spaceSwitchesDirection) {
                BoardNavigation.Space.SWITCH_DIRECTION
            } else {
                BoardNavigation.Space.CLEAR_AND_ADVANCE
            },
        )

    /** The store's values as the plain data the Solving page renders (AAD-2: :ui sees values and
     *  writers, never this store). */
    val solvingPrefs: SolvingPrefs
        get() = SolvingPrefs(
            skipFilledInWord = skipFilledInWord,
            endOfWordIsNextClue = endOfWordIsNextClue,
            backspaceIntoPreviousWord = backspaceIntoPreviousWord,
            swipeSensitivity = swipeSensitivity,
            outlinedMarks = outlinedMarks,
            spaceSwitchesDirection = spaceSwitchesDirection,
        )

    companion object {
        /** Namespaced so a future prefs surface never collides. */
        const val KEY_SKIP_FILLED = "nav.skipFilledInWord"
        const val KEY_END_OF_WORD_NEXT_CLUE = "nav.endOfWordIsNextClue"
        const val KEY_BACKSPACE_INTO_PREVIOUS_WORD = "nav.backspaceIntoPreviousWord"
        const val KEY_SWIPE_SENSITIVITY = "input.swipeSensitivity"
        /** iOS's key name, so the two stores read alike. */
        const val KEY_SPACE_SWITCHES_DIRECTION = "nav.spaceSwitchesDirection"
        /** The iOS key name, so the two stores read alike (UX.md "What syncs"). */
        const val KEY_OUTLINED_MARKS = "board.outlinedMarks"

        /** The SharedPreferences file the production backend reads. */
        const val PREFS_NAME = "crossy.navigation.settings"

        /** Resolve a stored swipe-sensitivity string to a case, defaulting to STANDARD for an absent
         *  value or one no case matches (a downgrade wrote a name this build dropped). */
        fun resolveSwipeSensitivity(raw: String?): SwipeSensitivity =
            SwipeSensitivity.entries.firstOrNull { it.name == raw } ?: SwipeSensitivity.STANDARD
    }
}

/** The composition-root helper: one store over the app's shared prefs file, so Settings edits and
 *  the room's entry read land in the same place (the single source across screens). Remembered per
 *  host so each composition holds one instance; the file makes them agree. */
@Composable
fun rememberNavigationSettingsStore(): NavigationSettingsStore {
    val context: Context = LocalContext.current
    return remember {
        NavigationSettingsStore(
            SharedPrefsNavigationBackend(
                context.getSharedPreferences(NavigationSettingsStore.PREFS_NAME, Context.MODE_PRIVATE),
            ),
        )
    }
}
