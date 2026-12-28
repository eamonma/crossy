// Things dealt in their order to a number of places so that the fullest is as little full as it can be: names to the
// arcs round the disc, and words to the lines of a title (vectors/long-player/README.md). Pure.

package crossy.longplayer

import kotlin.math.max

/** Nearer than this, two ways are as good as each other. */
private const val SAME = 1e-9

/** How full the fullest place is, over one when it does not go in, and where each begins and ends. */
internal class Dealt(val full: Double, val places: List<Pair<Int, Int>>)

/** Of ways that are as good, the one that puts more in the first place where they differ. [takes]: how much of a room the
 *  things from one to before another take. [least]: the fewest things a place may have, 0 or 1. */
internal fun deal(count: Int, rooms: List<Double>, least: Int, takes: (from: Int, to: Int) -> Double): Dealt? {
    var best: Dealt? = null
    fun go(at: Int, from: Int, full: Double, so: List<Pair<Int, Int>>) {
        best?.let { if (full >= it.full - SAME) return }
        val left = rooms.size - at - 1
        fun fullest(to: Int) = max(full, takes(from, to) / rooms[at])
        if (left == 0) {
            val all = fullest(count)
            if (best.let { it == null || all < it.full - SAME }) best = Dealt(all, so + (from to count))
            return
        }
        for (to in count - left * least downTo from + least) go(at + 1, to, fullest(to), so + (from to to))
    }
    if (count >= rooms.size * least) go(0, 0, 0.0, emptyList())
    return best
}
