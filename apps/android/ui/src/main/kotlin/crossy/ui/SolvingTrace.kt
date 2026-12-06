// The Solving page's route trace (design/settings/UX.md, "Solving"; twin of apps/ios
// SolvingTrace.swift): the word CROSS on a five-square strip, R and S prefilled, typing starting on
// the O. Truth by construction: the steps are never authored. This type types the word into a
// synthetic grid through Android's real prefs-aware advance (BoardNavigation.typingAdvance with
// NavigationPrefs, the same call the room's InputActions.place makes on every keystroke) and records where the
// cursor lands after each letter. The view draws whatever comes back, so a change to the navigation
// rule moves the diagram with it.
//
// The synthetic grid is one row: the word in squares 0 to 4, a block at 5, and a second across clue
// at 6 to 8, so a Next clue move has somewhere to land. The second clue is empty, so the Tab order the
// next-clue move walks lands on its first square.

package crossy.ui

import crossy.store.BoardNavigation

class SolvingTrace(prefs: BoardNavigation.NavigationPrefs) {
    /** Where the cursor lands after a keystroke: a square of the word (0 to 4), or the first square of
     *  the next clue (drawn as the detached square after the word). */
    sealed interface Landing {
        data class Square(val index: Int) : Landing
        data object NextClue : Landing
    }

    /** One keystroke: the letter lands in [typed], then the cursor moves to [landing]. [isEndOfWord]
     *  marks the move the end-of-word rule made (no forward square was left in the word); the view
     *  arcs it below the word, the in-word hops above. */
    data class Step(val typed: Int, val landing: Landing, val isEndOfWord: Boolean)

    /** One drawable moment: the squares holding a letter and where the cursor sits. */
    data class Frame(val filled: Set<Int>, val cursor: Landing)

    val steps: List<Step>

    init {
        val filled = prefilled.toMutableSet()
        var cursor = START
        val out = mutableListOf<Step>()
        while (out.size < KEYSTROKE_CAP) {
            // Skip off steps onto the prefilled S, so that keystroke is an overwrite.
            val hadLetter = cursor in filled
            filled += cursor
            val next = BoardNavigation.typingAdvance(
                geometry, isAcross = true, from = cursor, filled = filled, hadLetter = hadLetter, prefs = prefs,
            )
            val inWord = next.isAcross && next.cell in word.indices
            val landing: Landing = if (inWord) Landing.Square(next.cell) else Landing.NextClue
            // An in-word hop moves forward inside the word; anything else (a wrap back, a stay on a
            // full word, a jump to another clue) is the end-of-word rule.
            val endOfWord = !inWord || next.cell <= cursor
            out += Step(typed = cursor, landing = landing, isEndOfWord = endOfWord)
            if (endOfWord) break
            cursor = next.cell
        }
        steps = out
    }

    /** The diagram after [after] keystrokes (clamped to the trace): each typed square holds its letter
     *  and the cursor sits where the last keystroke sent it. */
    fun frame(after: Int): Frame {
        val n = after.coerceIn(0, steps.size)
        val filled = prefilled.toMutableSet()
        steps.take(n).forEach { filled += it.typed }
        val cursor = if (n == 0) Landing.Square(START) else steps[n - 1].landing
        return Frame(filled, cursor)
    }

    /** The finished diagram, the page's resting state. */
    val finished: Frame get() = frame(steps.size)

    companion object {
        /** The word on the strip. */
        val word: List<String> = listOf("C", "R", "O", "S", "S")

        /** R and the first S stand filled before typing starts. */
        val prefilled: Set<Int> = setOf(1, 3)

        /** Typing starts on the O. */
        const val START = 2

        /** The synthetic grid: the word, a block, then the next clue. */
        internal val geometry = BoardNavigation.Geometry(cols = 9, rows = 1, blocks = setOf(5))

        /** Past this many keystrokes the trace stops regardless (a guard, never reached: every rule
         *  ends the word within its five squares). */
        private const val KEYSTROKE_CAP = 8
    }
}
