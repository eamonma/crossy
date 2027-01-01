// The smooth curve through a line's points (packages/hand/HAND.md, "The curve"). Only + - * / and the square root, so that
// every platform gets the same bits.
package crossy.hand

import kotlin.math.sqrt

/** A line turns sharply where the cosine of the turn is under this: 60 degrees. */
private const val SHARP = 0.5

/** The curve is drawn in steps of about this, in squares. */
private const val STEP = 0.01
private const val MOST_STEPS = 32

/** A line's places, as closely as it is drawn. */
internal fun curve(line: List<HandPoint>): List<HandPoint> =
    line.take(1) + (0 until line.size - 1).flatMap { gap(line, it) }

/** The places after the point [at], up to the next one and with it. */
internal fun gap(line: List<HandPoint>, at: Int): List<HandPoint> {
    val b = line[at]
    val c = line[at + 1]
    val fromEnd = isEnd(line, at)
    val toEnd = isEnd(line, at + 1)
    if (fromEnd && toEnd) return listOf(c)
    val a = if (fromEnd) HandPlace(2 * b.x - c.x, 2 * b.y - c.y) else line[at - 1].place
    val d = if (toEnd) HandPlace(2 * c.x - b.x, 2 * c.y - b.y) else line[at + 2].place
    val count = (distance(b.place, c.place) / STEP).toInt().coerceIn(1, MOST_STEPS)
    return (1 until count).map { step ->
        val part = step.toDouble() / count
        val place = between(a, b.place, c.place, d, part)
        HandPoint(place.x, place.y, b.width + (c.width - b.width) * part, b.time + (c.time - b.time) * part)
    } + c
}

/** Not a library's hypot: two of those may differ in the last bit. */
internal fun distance(a: HandPlace, b: HandPlace): Double {
    val x = b.x - a.x
    val y = b.y - a.y
    return sqrt(x * x + y * y)
}

private fun isEnd(line: List<HandPoint>, at: Int): Boolean {
    if (at == 0 || at == line.size - 1) return true
    val a = line[at - 1].place
    val b = line[at].place
    val c = line[at + 1].place
    val long = distance(a, b) * distance(b, c)
    val along = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)
    return long > 0 && along / long < SHARP
}

/** Centripetal Catmull-Rom from [b] to [c]. */
private fun between(a: HandPlace, b: HandPlace, c: HandPlace, d: HandPlace, part: Double): HandPlace {
    fun knot(p: HandPlace, q: HandPlace) = maxOf(0.0001, sqrt(distance(p, q)))
    val t1 = knot(a, b)
    val t2 = t1 + knot(b, c)
    val t3 = t2 + knot(c, d)
    val t = t1 + (t2 - t1) * part
    fun mix(p: HandPlace, q: HandPlace, from: Double, to: Double): HandPlace {
        val share = (t - from) / (to - from)
        return HandPlace(p.x + (q.x - p.x) * share, p.y + (q.y - p.y) * share)
    }
    val p = mix(a, b, 0.0, t1)
    val q = mix(b, c, t1, t2)
    val r = mix(c, d, t2, t3)
    return mix(mix(p, q, 0.0, t2), mix(q, r, t1, t3), t1, t2)
}
