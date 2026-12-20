// The per-device navigation preferences the typing advance and Backspace read as data (INV-9: the
// engine takes no ambient config; a preference arrives in the call, never from a global). Twin of
// apps/ios CrossyEngine/NavigationPrefs.swift and packages/engine NavigationPrefs. The persistence
// and the settings UI live in the app layers, and only the resolved value reaches here.
//
// `NavigationPrefs.DEFAULT` is the engine default the navigation vectors assume for any pref a case
// omits (vectors/README.md): skip filled cells inside the word, wrap to its first blank at its end,
// and Backspace stops at a word's start. Platform defaults differ (Android turns backspace into
// previous word on in NavigationSettingsStore) and are resolved before the call.

package crossy.engine

/** What typing does when forward motion leaves no cell in the word. */
enum class EndOfWordBehavior {
    /** Wrap back to the word's first blank when the word is incomplete, else stay on the square
     *  just typed (owner ruling 2026-12-05, NYT: no blank left means no move; typing-overwrite.json,
     *  full-word-asymmetry.json). */
    FIRST_BLANK,

    /** Advance to the next clue in the Tab traversal order, never wrapping back within the word
     *  (the NYT "next clue" style). */
    NEXT_CLUE,
}

/** What Space does (owner ruling 2026-12-15). */
enum class SpaceBehavior {
    /** Clear the square and step one square forward in the word, clamping at its end (the default
     *  everywhere; space-clear-advance.json). */
    CLEAR_AND_ADVANCE,

    /** Toggle across/down on the same square and write nothing, as the NYT player does
     *  (space-switch-direction.json). */
    SWITCH_DIRECTION,
}

/**
 * The navigation preferences a person can set per device. `skipFilledInWord` on (the NYT default)
 * advances over already-filled cells to the next blank inside the word when typing into an empty
 * cell; off advances to the immediately next cell regardless of fill. `backspaceIntoPreviousWord`
 * on lets Backspace on an empty word start move to the end of the previous clue (owner ruling
 * 2026-12-05); off, Backspace stops there. `space` picks what Space does (owner ruling
 * 2026-12-15). `skipFinishedClues` on (the default) lets Tab, Shift+Tab, Next clue and the clue
 * swipes pass over clues whose squares are all filled; off, they take the adjacent clue, full or
 * not (owner ruling 2026-12-19). Filled, never correct: the client does not know correctness (INV-6).
 */
data class NavigationPrefs(
    val skipFilledInWord: Boolean,
    val endOfWord: EndOfWordBehavior,
    val backspaceIntoPreviousWord: Boolean = false,
    val space: SpaceBehavior = SpaceBehavior.CLEAR_AND_ADVANCE,
    val skipFinishedClues: Boolean = true,
) {
    companion object {
        /** The engine default the navigation vectors assume. */
        val DEFAULT = NavigationPrefs(skipFilledInWord = true, endOfWord = EndOfWordBehavior.FIRST_BLANK)
    }
}
