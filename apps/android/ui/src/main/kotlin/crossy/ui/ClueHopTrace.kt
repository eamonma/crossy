// The Solving page's clue hop (design/settings/UX.md, "Solving", Between clues; twin of apps/web
// clueHop.ts). Like the CROSS trace it is truth by construction: it runs BoardNavigation.tabTarget and
// backspaceTarget, the calls the room's InputActions make, over a tiny grid, and the view draws
// whatever comes back. Nothing here knows what the prefs mean.
//
// The grid is 4 by 3 with no blocks: three stacked across clues, the middle one the full word HOPS.
// The cursor starts on the first square. Next clue (Tab) runs until the cursor reaches the third
// clue, then Backspace runs once on its empty first square. Skip finished clues decides whether Next
// clue stops on HOPS; Backspace into previous word decides whether Backspace goes back to the end of
// HOPS (clearing the S) or stays put.

package crossy.ui

import crossy.store.BoardNavigation

class ClueHopTrace(prefs: BoardNavigation.NavigationPrefs) {
    enum class Kind { TAB, BACKSPACE }

    /** One cursor move: Next clue, or the one Backspace, which [clears] the square it lands on when
     *  that square held a letter. */
    data class Step(val from: Int, val to: Int, val kind: Kind, val clears: Int?)

    /** One drawable moment: how many moves are drawn, where the cursor sits, the squares cleared. */
    data class Frame(val moves: Int, val cursor: Int, val cleared: Set<Int>)

    val steps: List<Step>

    init {
        val filled = full.toSet()
        val out = mutableListOf<Step>()
        var cursor = START
        var isAcross = true
        var tabs = 0
        while (cursor < LAST_ROW_START && tabs < MAX_TABS) {
            val landing = BoardNavigation.tabTarget(geometry, isAcross, cursor, forward = true, filled = filled, prefs = prefs)
            out += Step(cursor, landing.cell, Kind.TAB, clears = null)
            cursor = landing.cell
            isAcross = landing.isAcross
            tabs += 1
        }
        val back = BoardNavigation.backspaceTarget(geometry, isAcross, cursor, filled, prefs)
        out += Step(cursor, back.cell, Kind.BACKSPACE, clears = back.cell.takeIf { it in filled })
        steps = out
    }

    /** The diagram after [after] moves (clamped). */
    fun frame(after: Int): Frame {
        val n = after.coerceIn(0, steps.size)
        val drawn = steps.take(n)
        return Frame(
            moves = n,
            cursor = drawn.lastOrNull()?.to ?: START,
            cleared = drawn.mapNotNull { it.clears }.toSet(),
        )
    }

    /** The finished diagram, the page's resting state. */
    val finished: Frame get() = frame(steps.size)

    companion object {
        const val COLS = 4
        const val ROWS = 3

        /** The full word on the middle row. */
        val word: List<String> = listOf("H", "O", "P", "S")

        /** Its squares. */
        val full: List<Int> = listOf(4, 5, 6, 7)

        /** The cursor starts on the first square. */
        const val START = 0

        internal val geometry = BoardNavigation.Geometry(cols = COLS, rows = ROWS, blocks = emptySet())

        /** The third clue's first square: Next clue runs until it lands there. */
        private const val LAST_ROW_START = COLS * (ROWS - 1)

        /** A guard: one Next clue per clue in the cycle is more than the route ever takes. */
        private const val MAX_TABS = ROWS + COLS
    }
}
