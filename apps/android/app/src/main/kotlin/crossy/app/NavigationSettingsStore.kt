// The per-device typing preferences, persisted in SharedPreferences (personal-settings slice 1),
// the Android twin of iOS NavigationSettingsStore. Client-local and off the wire entirely: these
// knobs shape only where this device's cursor lands after a keystroke, so they never touch the
// shared board (INV-6 is unaffected; nothing here is a game mutation).
//
// Persistence is a platform concern, so the store lives here in :app over plain SharedPreferences
// (not secret material, so no Keystore) behind a small backend port (AAD-2): production wraps
// SharedPreferences, tests inject an in-memory map, so the round trip and the default resolution are
// verifiable pure on the JVM. Which key holds which setting is the Solving registry's
// (crossy.ui.SolvingSettingsRegistry). The store maps its values to BoardNavigation's plain prefs,
// never to an engine type. The Android defaults: skip filled cells, wrap to the word's first blank, and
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
import crossy.ui.SolvingSettingsRegistry
import crossy.ui.SolvingStorage
import crossy.ui.SwipeSensitivity

/** The persistence seam (AAD-2): the store reads and writes its prefs through this, so its logic is
 *  exercised against an in-memory fake with no Android framework. It is the Solving registry's
 *  [SolvingStorage]: booleans for the switches and End of word, a raw string for the swipe
 *  sensitivity (its enum case name). */
interface NavigationPrefsBackend : SolvingStorage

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

/**
 * The Solving page's values, loaded and saved through the Solving registry
 * (crossy.ui.SolvingSettingsRegistry, pinned to vectors/settings/solving.json), which names each
 * setting's stored key and its field. One Compose state holds them all, so a write recomposes every
 * reader. A new setting is a registry entry and a SolvingPrefs field; nothing here changes.
 */
class NavigationSettingsStore(private val backend: NavigationPrefsBackend) {
    /** The store's values as the plain data the Solving page renders (AAD-2: :ui sees values and
     *  one writer, never this store). */
    var solvingPrefs by mutableStateOf(SolvingSettingsRegistry.load(backend))
        private set

    /** Adopt [next], persisting each setting whose value changed under its registry key. */
    fun update(next: SolvingPrefs) {
        val current = solvingPrefs
        for (setting in SolvingSettingsRegistry.all) {
            if (!setting.same(current, next)) setting.save(next, backend)
        }
        solvingPrefs = next
    }

    /** On (the NYT default, and the pre-slice behavior): typing advances past already-filled cells to
     *  the next blank inside the word. Off: advance to the immediately next cell regardless of fill. */
    val skipFilledInWord: Boolean get() = solvingPrefs.skipFilledInWord

    /** True selects "move to the next clue" at the end of a word; false (the default) wraps to the
     *  word's first blank. Stored as the boolean the picker toggles, mapped to `EndOfWord` at the
     *  boundary. */
    val endOfWordIsNextClue: Boolean get() = solvingPrefs.endOfWordIsNextClue

    /** On (the Android default, as on the NYT mobile player): Backspace on an empty first square
     *  moves to the end of the previous clue and clears that square (owner ruling 2026-12-05). */
    val backspaceIntoPreviousWord: Boolean get() = solvingPrefs.backspaceIntoPreviousWord

    /** Off (the default everywhere): Space clears the square and moves on. On: Space switches between
     *  across and down in place (owner ruling 2026-12-15). Only a hardware keyboard has a Space key. */
    val spaceSwitchesDirection: Boolean get() = solvingPrefs.spaceSwitchesDirection

    /** On (the default everywhere): Next clue, Tab and the clue swipes pass over full clues. Off: they
     *  take the adjacent clue, full or not (owner ruling 2026-12-19). */
    val skipFinishedClues: Boolean get() = solvingPrefs.skipFinishedClues

    /** How readily a grid swipe turns the page (twin of iOS swipeSensitivity). An absent or
     *  unrecognized stored value resolves to STANDARD, so an untouched device keeps the pre-tuning
     *  swipe grammar and the swipe tables stay pinned. */
    val swipeSensitivity: SwipeSensitivity get() = solvingPrefs.swipeSensitivity

    /** The Board switch (design/settings/UX.md §Solving; twin of iOS `board.outlinedMarks`): outline
     *  cursors and words instead of tinting them. Off by default (owner ruling 2026-12-05). */
    val outlinedMarks: Boolean get() = solvingPrefs.outlinedMarks

    /** On (the default everywhere): the board makes room for a clue that names another
     *  (design/solve/SALIENCE.md Y4), handed to the room as plain data. */
    val makesRoom: Boolean get() = solvingPrefs.makesRoom

    /** Off (the default everywhere): what a maker had on the board is drawn (PROTOCOL.md section 12, "A picture on the
     *  board"). On, it is left out, on this device alone. The switch is in the room, on the facts sheet of a puzzle that
     *  has a picture, and not on the Solving page, so the registry does not name it. */
    var plainGrid by mutableStateOf(backend.getBoolean(KEY_PLAIN_GRID, false))
        private set

    fun updatePlainGrid(value: Boolean) {
        backend.putBoolean(KEY_PLAIN_GRID, value)
        plainGrid = value
    }

    fun updateSkipFilledInWord(value: Boolean) = update(solvingPrefs.copy(skipFilledInWord = value))
    fun updateEndOfWordIsNextClue(value: Boolean) = update(solvingPrefs.copy(endOfWordIsNextClue = value))
    fun updateBackspaceIntoPreviousWord(value: Boolean) = update(solvingPrefs.copy(backspaceIntoPreviousWord = value))
    fun updateSpaceSwitchesDirection(value: Boolean) = update(solvingPrefs.copy(spaceSwitchesDirection = value))
    fun updateSkipFinishedClues(value: Boolean) = update(solvingPrefs.copy(skipFinishedClues = value))
    fun updateSwipeSensitivity(value: SwipeSensitivity) = update(solvingPrefs.copy(swipeSensitivity = value))
    fun updateOutlinedMarks(value: Boolean) = update(solvingPrefs.copy(outlinedMarks = value))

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
            skipFinishedClues = skipFinishedClues,
        )

    companion object {
        /** The shipped keys, which never change (the registry carries the same strings). */
        const val KEY_SKIP_FILLED = "nav.skipFilledInWord"
        const val KEY_END_OF_WORD_NEXT_CLUE = "nav.endOfWordIsNextClue"
        const val KEY_BACKSPACE_INTO_PREVIOUS_WORD = "nav.backspaceIntoPreviousWord"
        const val KEY_SWIPE_SENSITIVITY = "input.swipeSensitivity"
        /** iOS's key name, so the two stores read alike. */
        const val KEY_SPACE_SWITCHES_DIRECTION = "nav.spaceSwitchesDirection"
        /** The iOS key name, so the two stores read alike (UX.md "What syncs"). */
        const val KEY_OUTLINED_MARKS = "board.outlinedMarks"
        /** iOS's key name too. */
        const val KEY_SKIP_FINISHED_CLUES = "nav.skipFinishedClues"

        /** And this one. */
        const val KEY_PLAIN_GRID = "board.plainGrid"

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
