// The knock that unlocks the hidden themes (vectors/themes `hidden`): Crosstopher stands at the foot
// of the Colours page, and five taps on him, each within two seconds of the one before, unlock the
// hidden pair on this device. He grows more uneasy with each tap and looks away on the fifth. A pause
// longer than the window starts the count over. Pure, with the clock injected, so the timing is held
// by unit tests (ThemeUnlockTests); the page reads it and draws him.

package crossy.ui

import crossy.design.crosstopher.CrosstopherExpression

class ThemeUnlockTaps(private val now: () -> Long) {
    private var count = 0
    private var last = 0L

    /** One tap on him. True on the tap that unlocks, the fifth in a run; the run then starts over. */
    fun tap(): Boolean {
        val t = now()
        count = if (count > 0 && t - last <= WINDOW_MS) count + 1 else 1
        last = t
        if (count < TAPS) return false
        count = 0
        return true
    }

    /** Taps in the current run: zero once the window has passed since the last one. */
    fun streak(): Int = if (count > 0 && now() - last <= WINDOW_MS) count else 0

    companion object {
        const val TAPS = 5
        const val WINDOW_MS = 2_000L

        /** His face for a run of [streak] taps: watching at rest, then curious, a side-eye, worried
         *  and shy as the taps mount, and looking away once the hidden themes are out. His existing
         *  expressions only (docs/design/crosstopher/README.md). */
        fun expression(streak: Int, unlocked: Boolean): CrosstopherExpression = when {
            unlocked -> CrosstopherExpression.AWAY
            streak <= 0 -> CrosstopherExpression.WATCHING
            streak == 1 -> CrosstopherExpression.CURIOUS
            streak == 2 -> CrosstopherExpression.SIDE_EYE
            streak == 3 -> CrosstopherExpression.WORRIED
            else -> CrosstopherExpression.SHY
        }
    }
}
