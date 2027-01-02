// The arithmetic that every player does alike: how a movement goes, and what is between two colours.
package crossy.boards

import kotlin.math.floor

internal fun lerp(a: Double, b: Double, t: Double): Double = a + (b - a) * t

private fun cubed(u: Double): Double = u * u * u

/** Slowly away and slowly there. */
fun gentle(u: Double): Double = if (u < 0.5) 4 * cubed(u) else 1 - 4 * cubed(1 - u)

internal fun settle(u: Double): Double = 1 - cubed(1 - u)

enum class Ease {
    EVEN, GENTLE, SETTLE, PAST;

    internal fun at(u: Double): Double = when (this) {
        EVEN -> u
        GENTLE -> gentle(u)
        SETTLE -> settle(u)
        PAST -> 1 - 2.4 * cubed(1 - u) + 1.4 * (1 - u) * (1 - u)
    }
}

/** To the nearest, and a half goes up, as every reader of a drawing has it. */
internal fun rounded(value: Double, places: Int = 1): Double = floor(value * places + 0.5) / places

internal fun mixed(a: Int, b: Int, t: Double): Int {
    if (t <= 0 || a == b) return a
    if (t >= 1) return b
    fun part(shift: Int): Int = rounded(lerp((a shr shift and 255).toDouble(), (b shr shift and 255).toDouble(), t)).toInt() shl shift
    return part(16) or part(8) or part(0)
}

/** A colour that one of the two does not have is the other's. */
internal fun mixed(a: BoardColors?, b: BoardColors?, t: Double): BoardColors? {
    if (a == null || b == null) return if (t >= 1) b ?: a else a ?: b
    if (t <= 0 || a == b) return a
    if (t >= 1) return b
    fun all(x: List<Int>, y: List<Int>): List<Int> =
        List(maxOf(x.size, y.size)) { i -> mixed(x.getOrElse(i) { y[i] }, y.getOrElse(i) { x[i] }, t) }
    return BoardColors(all(a.day, b.day), all(a.night, b.night))
}
