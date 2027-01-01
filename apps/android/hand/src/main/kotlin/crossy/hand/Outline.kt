// A hand's shape: the parts to fill in one colour, by the nonzero rule (packages/hand/HAND.md, "The shape").
package crossy.hand

import kotlin.math.sqrt

data class HandPlace(val x: Double, val y: Double)

internal val HandPoint.place get() = HandPlace(x, y)

/** Each goes round as a clock's hands do on a screen, a circle too, so they may lie over each other. */
sealed interface HandPart {
    data class Ribbon(val places: List<HandPlace>) : HandPart
    data class Round(val at: HandPlace, val radius: Double) : HandPart
}

/** The line is cut, with a circle there, where the cosine of a turn is under this. */
private const val CUT = 0.8

/** In squares. [until] is seconds into the writing, and [least] the thinnest a line may be. */
fun Hand.outline(until: Double = Double.POSITIVE_INFINITY, least: Double = 0.0): List<HandPart> =
    lines.flatMap { ribbons(shown(curve(it), until), least) }

/** What is written by then, the last of it on its way to the next place. */
private fun shown(places: List<HandPoint>, until: Double): List<HandPoint> {
    val next = places.indexOfFirst { it.time > until }
    if (next < 0) return places
    val written = places.take(next)
    val a = written.lastOrNull() ?: return emptyList()
    val b = places[next]
    val part = (until - a.time) / (b.time - a.time)
    return written + HandPoint(
        a.x + (b.x - a.x) * part, a.y + (b.y - a.y) * part, a.width + (b.width - a.width) * part, until,
    )
}

private fun ribbons(places: List<HandPoint>, least: Double): List<HandPart> {
    val spots = mutableListOf<HandPart.Round>()
    for (point in places) {
        val radius = maxOf(point.width, least) / 2
        val last = spots.lastOrNull()
        if (last == null || last.at.x != point.x || last.at.y != point.y) {
            spots += HandPart.Round(point.place, radius)
        } else {
            spots[spots.size - 1] = last.copy(radius = maxOf(last.radius, radius))
        }
    }
    val parts = mutableListOf<HandPart>()
    parts += spots.take(1)
    val ways = spots.zipWithNext { (from), (to) ->
        val long = distance(from, to)
        Way((to.x - from.x) / long, (to.y - from.y) / long, long)
    }
    var start = 0
    for (at in 1 until spots.size) {
        if (at < ways.size && !isCut(ways[at - 1], ways[at], spots[at].radius)) continue
        val left = mutableListOf<HandPlace>()
        val right = mutableListOf<HandPlace>()
        for (k in start..at) {
            val (spot, radius) = spots[k]
            val before = ways[maxOf(start, k - 1)]
            val after = ways[minOf(at - 1, k)]
            val wayX = before.x + after.x
            val wayY = before.y + after.y
            val long = sqrt(wayX * wayX + wayY * wayY)
            val x = wayY / long * radius
            val y = -wayX / long * radius
            left += HandPlace(spot.x + x, spot.y + y)
            right += HandPlace(spot.x - x, spot.y - y)
        }
        parts += HandPart.Ribbon(left + right.asReversed())
        parts += spots[at]
        start = at
    }
    return parts
}

private class Way(val x: Double, val y: Double, val long: Double)

/** A sharp turn, or a bend tighter than the line's own radius, whose inner side would fold over and leave holes. */
private fun isCut(before: Way, after: Way, radius: Double): Boolean {
    val cosine = before.x * after.x + before.y * after.y
    val short = minOf(before.long, after.long)
    return cosine < CUT || 2 * radius * radius * (1 - cosine) > short * short
}
