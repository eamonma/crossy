// Cursor navigation on the store ring. ARCHITECTURE.md §3 has the store calling the engine
// synchronously for navigation, and AAD-1 keeps :engine out of :ui's imports, so this facade is
// the declared surface the input layer (roadmap I2b) drives navigation through. Type mapping
// only: each rule lives in :engine where the navigation vectors pin it (PROTOCOL.md §13,
// DESIGN.md §5), and nothing here restates one. Twin of apps/ios BoardNavigation.swift. The
// pref-aware typing advance, once composed here, now lives in :engine (crossy.engine
// typingAdvance) like its iOS and TypeScript twins, so the vectors pin it directly.

package crossy.store

import crossy.engine.Direction
import crossy.engine.EndOfWordBehavior
import crossy.engine.Grid
import crossy.engine.Landing
import crossy.engine.SpaceBehavior
import crossy.engine.TabTarget
import crossy.engine.Toward
import crossy.engine.WordBounds
import crossy.engine.backspaceTarget
import crossy.engine.getNextCell
import crossy.engine.spaceTarget
import crossy.engine.tabTarget
import crossy.engine.typingAdvance
import crossy.engine.wordBounds
import crossy.engine.NavigationPrefs as EngineNavigationPrefs

object BoardNavigation {
    /** Grid geometry in plain values, the engine's `Grid` re-expressed so callers above the store
     * never name an engine type. */
    data class Geometry(val cols: Int, val rows: Int, val blocks: Set<Int>) {
        internal val grid: Grid get() = Grid(cols, rows, blocks)
    }

    /** A Tab landing in plain values: the cell and whether the landing clue is across. */
    data class TabLanding(val cell: Int, val isAcross: Boolean)

    /** A typing or Backspace landing in plain values: the cell and whether the landing clue is
     * across. The `.NEXT_CLUE` end-of-word move and Backspace into the previous word may cross the
     * across/down axis, so the axis rides back with the cell rather than being pinned by the
     * caller. Twin of iOS's `(cell, isAcross)` return. */
    data class TypingLanding(val cell: Int, val isAcross: Boolean)

    /** What to do on reaching the end of a word while typing (personal-settings slice 1), the
     * engine's `EndOfWordBehavior` in plain values. `FIRST_BLANK` wraps back to the word's first
     * blank when the word is incomplete, else stays on the square just typed (typing-overwrite.json);
     * `NEXT_CLUE` leaves for the next clue in the Tab order, never wrapping back within the word. */
    enum class EndOfWord { FIRST_BLANK, NEXT_CLUE }

    /** What Space does (owner ruling 2026-12-15), the engine's `SpaceBehavior` in plain values:
     * clear the square and step one forward in the word (the default), or switch across and down in
     * place and write nothing (space-switch-direction.json). */
    enum class Space { CLEAR_AND_ADVANCE, SWITCH_DIRECTION }

    /** A Space landing in plain values: the cell, its axis, and whether Space clears the square it
     * leaves (the client sends the clear only if that square holds a letter). */
    data class SpaceLanding(val cell: Int, val isAcross: Boolean, val clear: Boolean)

    /** The per-device navigation preferences a person can set, the `Geometry` pattern in plain
     * values. `DEFAULT` is the engine default the navigation vectors assume (backspace into
     * previous word off); the Android platform default (on) lives in NavigationSettingsStore,
     * which every room reads. */
    data class NavigationPrefs(
        val skipFilledInWord: Boolean,
        val endOfWord: EndOfWord,
        val backspaceIntoPreviousWord: Boolean = false,
        val space: Space = Space.CLEAR_AND_ADVANCE,
        /** Tab, Next clue and the clue swipes pass over full clues (on, the default) or take the
         *  adjacent clue, full or not (owner ruling 2026-12-19). */
        val skipFinishedClues: Boolean = true,
    ) {
        internal val engine: EngineNavigationPrefs
            get() = EngineNavigationPrefs(
                skipFilledInWord = skipFilledInWord,
                endOfWord = when (endOfWord) {
                    EndOfWord.FIRST_BLANK -> EndOfWordBehavior.FIRST_BLANK
                    EndOfWord.NEXT_CLUE -> EndOfWordBehavior.NEXT_CLUE
                },
                backspaceIntoPreviousWord = backspaceIntoPreviousWord,
                space = when (space) {
                    Space.CLEAR_AND_ADVANCE -> SpaceBehavior.CLEAR_AND_ADVANCE
                    Space.SWITCH_DIRECTION -> SpaceBehavior.SWITCH_DIRECTION
                },
                skipFinishedClues = skipFinishedClues,
            )

        companion object {
            val DEFAULT = NavigationPrefs(skipFilledInWord = true, endOfWord = EndOfWord.FIRST_BLANK)
        }
    }

    private fun direction(isAcross: Boolean): Direction =
        if (isAcross) Direction.ACROSS else Direction.DOWN

    private fun toward(forward: Boolean): Toward =
        if (forward) Toward.FORWARD else Toward.BACKWARD

    /** The initial cursor position: first playable cell (DESIGN.md §5), computed as the engine's
     * out-of-range clamp exactly as the web's `initialSelection` does, so the rule is never
     * restated. */
    fun initialCell(geometry: Geometry): Int =
        getNextCell(geometry.grid, Direction.ACROSS, -1, Toward.FORWARD)

    /** Single-cell advance with block-skip (the seed's getNextCell; the single-cell-advance
     * vectors). */
    fun step(
        geometry: Geometry,
        isAcross: Boolean,
        from: Int,
        forward: Boolean,
        canEscapeWord: Boolean = true,
    ): Int = getNextCell(geometry.grid, direction(isAcross), from, toward(forward), canEscapeWord)

    /** The word's inclusive extent along the axis from `from` (the word-bounds vectors). */
    fun wordBoundsOf(geometry: Geometry, isAcross: Boolean, from: Int): WordBounds =
        wordBounds(geometry.grid, direction(isAcross), from)

    /** The cursor move after a letter lands at `from`, with `filled` the board after that
     * keystroke and `hadLetter` whether `from` held a letter before it (the typing-advance,
     * typing-overwrite, and full-word-asymmetry vectors). The person's prefs arrive as data;
     * `NEXT_CLUE` may cross the across/down axis, so this returns the landing axis alongside the
     * cell. Twin of the iOS facade's `typingAdvance`. */
    fun typingAdvance(
        geometry: Geometry,
        isAcross: Boolean,
        from: Int,
        filled: Set<Int>,
        hadLetter: Boolean,
        prefs: NavigationPrefs,
    ): TypingLanding =
        typingAdvance(geometry.grid, direction(isAcross), from, filled, hadLetter, prefs.engine).plain()

    /** The cursor move on Backspace, which is also the only cell it may clear (the
     * backspace-step-back and backspace-previous-word vectors). With `backspaceIntoPreviousWord` on,
     * an empty word start moves to the previous clue, which may cross the across/down axis, so the
     * landing axis rides back too. */
    fun backspaceTarget(
        geometry: Geometry,
        isAcross: Boolean,
        from: Int,
        filled: Set<Int>,
        prefs: NavigationPrefs,
    ): TypingLanding = backspaceTarget(geometry.grid, direction(isAcross), from, filled, prefs.engine).plain()

    /** The cursor move on Space by the person's pref, and whether it clears the square it leaves
     * (the space-clear-advance and space-switch-direction vectors). */
    fun spaceTarget(geometry: Geometry, isAcross: Boolean, from: Int, prefs: NavigationPrefs): SpaceLanding {
        val landing = spaceTarget(geometry.grid, direction(isAcross), from, prefs.engine)
        return SpaceLanding(landing.cell, landing.direction == Direction.ACROSS, landing.clear)
    }

    private fun Landing.plain(): TypingLanding = TypingLanding(cell, direction == Direction.ACROSS)

    /** Tab and Shift+Tab over the circular clue cycle, axis crossing included (the next-word /
     * previous-word / full-word-asymmetry / skip-finished-clues vectors). `skipFinishedClues` is
     * the one pref it reads. */
    fun tabTarget(
        geometry: Geometry,
        isAcross: Boolean,
        from: Int,
        forward: Boolean,
        filled: Set<Int>,
        prefs: NavigationPrefs,
    ): TabLanding {
        val target: TabTarget =
            tabTarget(geometry.grid, direction(isAcross), from, toward(forward), filled, prefs.engine)
        return TabLanding(target.cell, target.direction == Direction.ACROSS)
    }
}
