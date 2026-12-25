// The patterns tried, as black squares that move (apps/web/src/slop/patterns.ts). An answer comes every two
// seconds with the last few patterns in it, and this plays them one after another at the screen's own pace.

package crossy.slop

import crossy.protocol.SlopAsk
import crossy.protocol.SlopTry

/** What is on the board now, and what is still to be shown. */
@ConsistentCopyVisibility
public data class PlayedPatterns private constructor(
    val askId: String,
    /** Null until there is a pattern. */
    val mask: List<String>? = null,
    /** Which try it is, and null for the one settled. */
    val n: Int? = null,
    val isSettled: Boolean = false,
    val blocks: List<SlopBlock> = emptyList(),
    /** The last try put in the queue. */
    private val heard: Int = 0,
    private val queue: List<SlopTry> = emptyList(),
    /** The pattern of the puzzle, once there is one. */
    private val last: List<String>? = null,
) {
    /** Take in what an answer says. What shows does not change until the next [step], but for a screen that
     *  arrives with the pattern settled, which has nothing to watch. */
    public fun hear(ask: SlopAsk): PlayedPatterns {
        if (ask.askId != askId) return of(ask)
        ask.mask?.let { settled ->
            if (last != null) return this
            val known = copy(last = settled)
            return if (heard == 0) known.settle(settled) else known.copy(queue = queue.takeLast(LEFT_WHEN_SETTLED))
        }
        val tries = ask.tries.filter { it.n > heard }
        val newest = tries.lastOrNull() ?: return this
        val next = copy(heard = newest.n, queue = queue + tries)
        return if (mask == null) next.step() else next
    }

    /** Whether there is a pattern still to show. */
    val hasNext: Boolean get() = queue.isNotEmpty() || (last != null && !isSettled)

    /** The next pattern. */
    public fun step(): PlayedPatterns {
        val next = queue.firstOrNull() ?: return if (last != null && !isSettled) settle(last) else this
        return copy(queue = queue.drop(1), n = next.n, mask = next.mask, blocks = SlopBlock.moved(blocks, next.mask))
    }

    /** Straight to the pattern that is final, for a screen with no time to play the rest. */
    public fun finish(): PlayedPatterns = generateSequence(this) { if (it.hasNext) it.step() else null }.last()

    private fun settle(settled: List<String>) =
        copy(mask = settled, n = null, isSettled = true, queue = emptyList(), blocks = SlopBlock.moved(blocks, settled))

    public companion object {
        /** Once the pattern is settled nobody waits for more of the ones that were not. */
        private const val LEFT_WHEN_SETTLED = 1

        /** For a screen that has just come in. */
        public fun of(ask: SlopAsk): PlayedPatterns = PlayedPatterns(ask.askId).hear(ask)
    }
}
