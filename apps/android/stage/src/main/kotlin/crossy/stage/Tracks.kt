// One thing about one actor over time. An event goes from what was there as it begins, so two that overlap run into
// each other.

package crossy.stage

import kotlin.math.PI
import kotlin.math.sin

private fun cubed(u: Double): Double = u * u * u

private fun bounced(u: Double): Double {
    val (n, d) = 7.5625 to 2.75
    fun bounce(middle: Double, low: Double) = n * (u - middle / d) * (u - middle / d) + low
    return when {
        u < 1 / d -> n * u * u
        u < 2 / d -> bounce(1.5, 0.75)
        u < 2.5 / d -> bounce(2.25, 0.9375)
        else -> bounce(2.625, 0.984375)
    }
}

internal fun StageEase.at(u: Double): Double = when (this) {
    StageEase.EVEN -> u
    StageEase.GLIDE -> if (u < 0.5) 4 * cubed(u) else 1 - 4 * cubed(1 - u)
    StageEase.SETTLE -> 1 - cubed(1 - u)
    StageEase.PAST -> 1 - 2.7 * cubed(1 - u) + 1.7 * (1 - u) * (1 - u)
    StageEase.FALL -> bounced(u)
    StageEase.RUSH -> cubed(u)
}

/** How far on something that takes this long is. */
internal fun farOn(at: Double, takes: Double, t: Double): Double = if (takes > 0) ((t - at) / takes).coerceIn(0.0, 1.0) else 1.0

/**
 * @property to where it goes, or null for one that goes [by] so much further than where it is
 * @property hop how high it jumps on the way
 */
internal class Leg(val at: Double, val takes: Double, val ease: StageEase, val to: Double? = null, val by: Double = 0.0, val hop: Double = 0.0)

/** What a track of legs, in the order of their times, has come to. */
internal fun List<Leg>.valueAt(t: Double, before: Double): Double {
    var value = before
    var hop = 0.0
    for (leg in this) {
        if (t < leg.at) break
        val u = farOn(leg.at, leg.takes, t)
        value += ((leg.to ?: (value + leg.by)) - value) * leg.ease.at(u)
        if (u < 1) hop += leg.hop * sin(PI * u)
    }
    return value - hop
}
