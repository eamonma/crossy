// The lettering cut into the back of a puzzle: one line for each stroke, as a pantograph engraves an instrument's panel.
// It is in no font, so it is one lettering on every platform (vectors/long-player/letters.json). Pure.

package crossy.longplayer

import java.text.Normalizer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/** Right, and down from where the letters stand. */
class Point(val x: Double, val y: Double)
internal typealias Stroke = List<Point>

/** How wide words are in the phone's own face, in their own heights. */
fun interface OwnWidth {
    fun of(words: String): Double
}

private class Letter(val wide: Double, val sides: String, val strokes: List<Stroke>)

private fun strokesOf(cut: String, dx: Double = 0.0, dy: Double = 0.0): List<Stroke> {
    val strokes = ArrayList<ArrayList<Point>>()
    val starts = cut.indices.filter { cut[it] in "MLE" }
    for ((i, start) in starts.withIndex()) {
        val n = cut.substring(start + 1, starts.getOrElse(i + 1) { cut.length }).trim().split(' ').map { it.toDouble() }
        when (cut[start]) {
            'M' -> strokes += arrayListOf(Point(n[0] + dx, n[1] + dy))
            'L' -> strokes.last() += Point(n[0] + dx, n[1] + dy)
            else -> {
                val (x, y, rx, ry, from) = n
                val round = n[5] - from
                val steps = max(1, ceil(abs(round) / Numbers.letters.step).toInt())
                for (k in 0..steps) {
                    val t = (from + round * k / steps) * PI / 180
                    strokes.last() += Point(x + rx * cos(t) + dx, y + ry * sin(t) + dy)
                }
            }
        }
    }
    return strokes
}

private val made = HashMap<String, Letter?>()
private fun letterOf(c: String): Letter? = synchronized(made) { if (c in made) made[c] else make(c).also { made[c] = it } }
private fun make(c: String): Letter? {
    val all = Numbers.letters
    all.cuts[c]?.let { return Letter(it.wide, it.sides, strokesOf(it.cut)) }
    all.crossed[c]?.let { (plain, stroke) ->
        val base = letterOf(plain)!!
        return Letter(base.wide, base.sides, base.strokes + strokesOf(stroke))
    }
    val (plain, name) = all.accented[c] ?: return null
    val base = letterOf(plain)!!
    val mark = all.marks.getValue(name)
    val up = if (!mark.isUnder && plain in all.tallOf) all.tallBy else 0.0
    return Letter(base.wide, base.sides, base.strokes + strokesOf(mark.cut, all.middle[plain] ?: (base.wide / 2), -up))
}

private fun composed(words: String): String = Normalizer.normalize(words, Normalizer.Form.NFC)

/** Each character by itself, one of two halves too. */
private fun characters(words: String): List<String> = buildList {
    var i = 0
    while (i < words.length) {
        val next = words.offsetByCodePoints(i, 1)
        add(words.substring(i, next))
        i = next
    }
}

/** Every letter of these is there to be cut. Words with one that is not are drawn in the phone's own face. */
fun canCut(words: String): Boolean = characters(composed(words)).all { it == " " || letterOf(it) != null }

private class Set(val letters: List<Pair<Letter, Double>>, val width: Double)

/** Each letter and where it starts, 100 high. */
private fun set(words: String): Set {
    val all = Numbers.letters
    val letters = ArrayList<Pair<Letter, Double>>()
    var x = 0.0
    var last: Letter? = null
    var before = ""
    for (c in characters(composed(words))) {
        val letter = if (c == " ") null else letterOf(c)
        if (letter == null) {
            x += all.space
            last = null
            continue
        }
        if (last != null) x += all.room.getValue(last.sides[1]) + all.room.getValue(letter.sides[0]) + (all.closer[before + c] ?: 0.0)
        else if (letters.isNotEmpty()) x += all.unspaced
        letters += letter to x
        x += letter.wide
        last = letter
        before = c
    }
    return Set(letters, x)
}

internal fun widthOf(words: String, high: Double, own: OwnWidth): Double =
    if (canCut(words)) set(words).width * high / 100 else own.of(composed(words)) * high

internal class CutWords(val strokes: List<Stroke>, val width: Double)

/** The words, starting at 0 and standing on 0. */
internal fun cutWords(words: String, high: Double): CutWords {
    val k = high / 100
    val set = set(words)
    return CutWords(set.letters.flatMap { (letter, x) -> letter.strokes.map { stroke -> stroke.map { Point((it.x + x) * k, it.y * k) } } }, set.width * k)
}

/** Where words stand round a circle: [r] is where their feet are, and [at] their middle, in degrees. [foot]: under the
 *  middle, and upright all the same. */
data class Round(val r: Double, val at: Double, val foot: Boolean) : On

/** The circle such words are measured along, halfway up them or near it. */
internal fun measuredOn(r: Double, foot: Boolean, high: Double): Double = r + (if (foot) -1 else 1) * high * Numbers.names.middle

/** The words round a circle about 0. */
internal fun cutRound(words: String, high: Double, round: Round): List<Stroke> {
    val k = high / 100
    val set = set(words)
    val on = measuredOn(round.r, round.foot, high)
    val way = if (round.foot) -1 else 1
    return set.letters.flatMap { (letter, x) ->
        val along = (x + letter.wide / 2 - set.width / 2) * k
        val turn = round.at * PI / 180 + way * along / on
        val c = cos(turn)
        val s = sin(turn)
        letter.strokes.map { stroke ->
            stroke.map {
                val right = (it.x - letter.wide / 2) * k * way
                val out = round.r - it.y * k * way
                Point(c * out - s * right, s * out + c * right)
            }
        }
    }
}

/** As much of the words as goes in, by width, and an ellipsis for the rest. */
internal fun fitWords(words: String, high: Double, room: Double, own: OwnWidth): String {
    if (widthOf(words, high, own) <= room) return words
    val all = characters(words).toMutableList()
    while (all.size > 1) {
        all.removeAt(all.size - 1)
        val less = all.joinToString("").trimEnd() + "…"
        if (widthOf(less, high, own) <= room) return less
    }
    return "…"
}
