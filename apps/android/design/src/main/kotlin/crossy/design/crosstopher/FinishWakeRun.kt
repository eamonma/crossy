// The finish wake's one run per game: the room feeds the celebration gate's one firing (INV-3) here;
// the run decides once, holds the wake for its beats, then lets it go. Pure over the caller's clock
// (seconds), so the once-only rule pins headlessly; :ui holds one per room screen. The twin of the
// iOS FinishWakeModel's decision.

package crossy.design.crosstopher

class FinishWakeRun {
    /** The wake while it plays, else null. */
    var wake: FinishWake? = null
        private set

    /** When it began, on the caller's clock (seconds). */
    var startedAt: Double? = null
        private set

    /** How many wakes this game has played here: at most one. */
    var plays: Int = 0
        private set

    private var decided = false

    /** The live completion edge, with the finishing square and the board. Decides once: a second edge
     *  (there is none for a game, INV-3) never wakes him again, even when the first did not. */
    fun observeEdge(finalCell: Int?, reduceMotion: Boolean, cols: Int, blocks: Set<Int>, nowSeconds: Double): FinishWake? {
        if (decided) return null
        decided = true
        val w = FinishWakeChooser.wake(bloom = true, finalCell = finalCell, reduce = reduceMotion, cols = cols, blocks = blocks)
            ?: return null
        wake = w
        startedAt = nowSeconds
        plays += 1
        return w
    }

    /** The beats are over: the board is the board again. */
    fun finish() {
        wake = null
        startedAt = null
    }
}
