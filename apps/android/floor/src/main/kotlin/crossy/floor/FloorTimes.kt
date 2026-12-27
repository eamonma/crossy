// How long the floor's frames take, for the read-out in a debug build and for drawing fewer points on a phone that
// cannot keep up. The thread that draws writes here and the one that asks reads.

package crossy.floor

import kotlin.math.abs

class FloorTimes {
    /** Milliseconds, the middle one and the worst. */
    data class Took(val mid: Double = 0.0, val worst: Double = 0.0)

    data class Told(
        /** Frames a second while it was being drawn, and how many came late. */
        val rate: Double = 0.0,
        val late: Int = 0,
        val step: Took = Took(),
        val draw: Took = Took(),
        /** Every frame drawn since the start: it stands still while nothing moves. */
        val drawn: Int = 0,
    )

    /** Every frame since the start: asked for, seen on the screen, and ended badly, and why the last of those did. */
    data class Counts(val asked: Int = 0, val seen: Int = 0, val broken: Int = 0, val error: String? = null)
    data class Done(val seen: Int, val broken: Int)

    private val apart = ArrayDeque<Pair<Double, Double>>()
    private val steps = ArrayDeque<Double>()
    private val draws = ArrayDeque<Double>()
    private var frames = 0
    private var done = Done(0, 0)
    private var ever = Counts()
    private val said = ArrayDeque<String>()

    private fun <T> ArrayDeque<T>.keep(one: T, most: Int = KEPT) {
        addLast(one)
        while (size > most) removeFirst()
    }

    /** A frame was asked for so long after the last, [due] when the screen next wanted one. Null after a rest. */
    @Synchronized fun frame(apart: Double?, due: Double, step: Double) {
        frames++
        if (apart != null) this.apart.keep(apart to due)
        steps.keep(step)
    }
    @Synchronized fun asked() {
        ever = ever.copy(asked = ever.asked + 1)
    }

    /** The graphics chip had a frame for so many seconds. */
    @Synchronized fun drawn(seconds: Double) = draws.keep(seconds)

    /** A frame has gone to the screen. */
    @Synchronized fun seen() {
        done = Done(done.seen + 1, 0)
        ever = ever.copy(seen = ever.seen + 1)
    }

    /** A frame has ended in an error. */
    @Synchronized fun broke(why: String) {
        done = done.copy(broken = done.broken + 1)
        ever = ever.copy(broken = ever.broken + 1, error = why)
    }

    /** Since this was last asked: frames seen on the screen, and those that ended in an error with none whole after. */
    @Synchronized fun takeDone(): Done = done.also { done = Done(0, 0) }

    /** Something worth knowing when no frame comes. The last few are kept, and one said again is not added. */
    @Synchronized fun note(line: String) {
        if (said.lastOrNull() != line) said.keep(line, most = 8)
    }
    val notes: List<String> @Synchronized get() = said.toList()
    val counts: Counts @Synchronized get() = ever

    /** The graphics chip's middle time over its last frames, once there are enough to go by. It starts over after
     *  each answer. */
    @Synchronized fun takeDraw(over: Int): Double? {
        if (draws.size < over) return null
        return draws.sorted()[draws.size / 2].also { draws.clear() }
    }

    /** The share of the last frames that came late, once there are so many: what there is to go by on a phone whose
     *  chip does not say how long it had a frame for. */
    @Synchronized fun takeLate(over: Int): Double? {
        if (apart.size < over) return null
        return (apart.count { isLate(it) }.toDouble() / apart.size).also { apart.clear() }
    }
    private fun isLate(one: Pair<Double, Double>) = one.first > one.second * 1.5

    val told: Told
        @Synchronized get() {
            fun took(all: List<Double>): Took {
                val sorted = all.sorted()
                return if (sorted.isEmpty()) Took() else Took(sorted[sorted.size / 2] * 1000, sorted.last() * 1000)
            }
            val sum = apart.sumOf { it.first }
            return Told(
                rate = if (abs(sum) > 0) apart.size / sum else 0.0, late = apart.count { isLate(it) }, step = took(steps), draw = took(draws),
                drawn = frames,
            )
        }

    private companion object {
        const val KEPT = 240
    }
}
