// A back baked: for each point of it which way it faces, how high it stands, how open it lies to the sky, its colour, and
// how it takes the light. Two pictures, a byte to a channel, that one small shader lights as the puzzle is turned
// (vectors/long-player/baked.json; design/crews/LONG-PLAYER.md). Plain arithmetic, the Kotlin of
// packages/long-player/src/bake.ts, and never on the main thread. Pure.

package crossy.longplayer

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Words drawn in the phone's own face: how much of each point of a box is ink, 0 to 255. [k]: points to a length. [x]
 *  and [y]: where the words start and stand in the box, in points. [width]: how wide the words are, as a length. */
class OwnFace(
    val words: String, val high: Double, val k: Double, val wide: Int, val tall: Int, val x: Int, val y: Int, val width: Double, val ink: ByteArray,
)

class Baked(
    val wide: Int,
    val tall: Int,
    /** Facing right, facing up, how high, how open. */
    val shape: ByteArray,
    /** Red, green, blue, sheen. */
    val coat: ByteArray,
    /** The brass pin, from the middle and as shares of the longer side: across, down, its radius. Null for none. */
    val pin: FloatArray?,
)

fun bake(plan: Plan, isDark: Boolean, faces: List<OwnFace> = emptyList(), points: Int = Numbers.points): Baked = Bed(plan, isDark, points).bake(faces)

private const val FAR = 1e9f

private fun clamp(v: Double, a: Double = 0.0, b: Double = 1.0): Double = if (v < a) a else if (v > b) b else v
private fun smooth(a: Double, b: Double, v: Double): Double {
    val t = clamp((v - a) / (b - a))
    return t * t * (3 - 2 * t)
}

/** The section of a round-nosed cutter, `e` in from its edge: steep at the lips and level along the bottom. */
private fun roundNosed(e: Double, half: Double): Double {
    val t = 1 - min(1.0, e / half)
    return sqrt(1 - t * t)
}
private fun length(x: Double, y: Double): Double = sqrt(x * x + y * y)

private class Bed(private val plan: Plan, isDark: Boolean, private val points: Int) {
    private val w = floor(plan.wide * points / 1000 + 0.5).toInt()
    private val h = floor(plan.tall * points / 1000 + 0.5).toInt()

    /** Points to a length as the plan has it. */
    private val k = plan.scale * points / 1000

    /** How high each point stands, its colour and its sheen. */
    private val high = FloatArray(w * h)
    private val coat = FloatArray(w * h * 4)
    private val near = FloatArray(w * h).apply { fill(FAR) }
    private val colours = Numbers.colours(isDark)

    fun bake(faces: List<OwnFace>): Baked {
        record()
        val drop = Numbers.names.drop
        for (it in plan.drops) {
            round(it.x, it.y, drop.r, person(it.slot), Numbers.sheen.drop) { t -> -drop.deep * (1 - t * t) }
        }
        for (placed in plan.words) {
            val (words, high, on, own) = placed
            if (own) {
                faces.firstOrNull { it.words == words && it.high == high }?.let { press(placed, it) }
                continue
            }
            val strokes = when (on) {
                is Round -> cutRound(words, high, on)
                is Straight -> cutWords(words, high).strokes.map { stroke -> stroke.map { Point(it.x + on.x, it.y + on.y) } }
            }
            cut(strokes, high * Numbers.cutter.wide, high * Numbers.cutter.deep)
        }
        roll()
        fun share(v: Double) = (v * k / points).toFloat()
        return Baked(w, h, shape(), ByteArray(coat.size) { (coat[it] + 0.5f).toInt().toByte() }, plan.winding.pin?.let { floatArrayOf(share(it.x), share(it.y), share(Numbers.pin.r)) })
    }

    private fun person(slot: Int?): IntArray = colours.people.getOrElse(slot ?: NOBODY) { colours.people[NOBODY] }
    private fun lower(i: Int, by: Double) {
        high[i] = (high[i] - by).toFloat()
    }

    /** Something over a point, `share` of it. */
    private fun lay(i: Int, share: Double, red: Int, green: Int, blue: Int, sheen: Double) {
        val at = i * 4
        val much = share.toFloat()
        coat[at] += (red - coat[at]) * much
        coat[at + 1] += (green - coat[at + 1]) * much
        coat[at + 2] += (blue - coat[at + 2]) * much
        coat[at + 3] += ((sheen * 255).toFloat() - coat[at + 3]) * much
    }
    private fun lay(i: Int, share: Double, colour: IntArray, sheen: Double) = lay(i, share, colour[0], colour[1], colour[2], sheen)

    /** The clay, and in it the disc with its line, its label and its pin. */
    private fun record() {
        val winding = plan.winding
        val disc = winding.disc
        val outer = winding.outer
        val pitch = winding.pitch
        val label = winding.label
        val placed = winding.placed
        val d = Numbers.disc
        val line = Numbers.line
        val sheen = Numbers.sheen
        val hole = Numbers.label.holeR
        val clay = colours.clay
        val black = colours.disc
        val emptyInk = IntArray(3) { (black[it] * line.emptyDark).toInt() }
        val people = plan.pieces.map { person(it.slot) }
        val froms = IntArray(plan.pieces.size) { plan.pieces[it].from }
        val tos = IntArray(plan.pieces.size) { plan.pieces[it].to }
        val pieceOf = IntArray(placed)
        for ((i, piece) in plan.pieces.withIndex()) pieceOf.fill(i, piece.from, piece.to)
        val long = line.long * pitch
        val half = pitch * line.wide / 2
        val thin = pitch * line.emptyWide / 2
        val filled = placed * long
        val cut = winding.n * long
        val hollow = if (winding.unknown > 0) cut - winding.unknown * long else 1e9

        for (j in 0 until h) for (i in 0 until w) {
            val at = j * w + i
            lay(at, 1.0, clay, sheen.clay)
            val x = (i + 0.5 - w / 2.0) / k
            val y = (j + 0.5 - h / 2.0) / k
            val far = length(x, y)
            val bed = clamp((disc + d.bedWide - far) * k + 0.5)
            if (bed == 0.0) continue
            lower(at, d.bedDeep * bed)
            val on = clamp((disc - far) * k + 0.5)
            if (on == 0.0) continue
            lower(at, -on * (d.up - d.edgeDown * smooth(d.edgeFrom, 1.0, far / disc)))
            lay(at, on, black, sheen.disc)
            val inside = clamp((label - far) * k + 0.5)
            if (inside > 0) {
                lower(at, -Numbers.label.up * inside)
                lay(at, inside, colours.label, sheen.label)
                val gone = clamp((hole - far) * k + 0.5)
                lower(at, Numbers.label.holeDeep * gone)
                lay(at, gone, black, sheen.label)
                continue
            }
            // Which turn of the line is nearest, how far along that this is, and how far off its middle.
            var angle = atan2(x, -y)
            if (angle < 0) angle += TURN
            val turn = floor((outer - far) / pitch - angle / TURN + 0.5)
            if (turn < 0) continue
            val a = angle + turn * TURN
            val off = abs(far - winding.out(a))
            if (off > half + 1 / k) continue
            val along = outer * a - pitch * a * a / (2 * TURN)
            if (along < filled) {
                val piece = pieceOf[min(placed - 1, (along / long).toInt())]
                val e = within(along - froms[piece] * long, tos[piece] * long - along, off, half)
                val share = clamp(e * k + 0.5)
                if (share == 0.0) continue
                lower(at, line.deep * roundNosed(max(0.0, e), half))
                lay(at, share, people[piece], sheen.line)
            } else if (along >= hollow && along < cut) {
                val e = within(along - hollow, cut - along, off, thin)
                lower(at, line.emptyDeep * roundNosed(max(0.0, e), thin))
                lay(at, clamp(e * k + 0.5), emptyInk, sheen.empty)
            }
        }
        val pin = winding.pin ?: return
        val n = Numbers.pin
        round(pin.x, pin.y, n.r + n.bedWide, null, 0.0) { -n.bedDeep }
        round(pin.x, pin.y, n.r, colours.brass, sheen.line) { t -> n.up + n.r * n.round * sqrt(1 - t * t * 0.96) }
    }

    /** How far inside a piece of the line a point is: from its two ends, and off its middle. */
    private fun within(start: Double, end: Double, off: Double, half: Double): Double {
        val corner = half * 2 * Numbers.line.corner
        val side = min(start, end) - Numbers.line.gap / 2
        val p = corner - side
        val q = corner - (half - off)
        return if (p > 0 && q > 0) corner - length(p, q) else min(side, half - off)
    }

    /** A round thing. [stands] gives its height from its middle, 0, to its edge, 1. */
    private inline fun round(x: Double, y: Double, r: Double, colour: IntArray?, sheen: Double, stands: (Double) -> Double) {
        box(x - r - 2, y - r - 2, x + r + 2, y + r + 2) { at, px, py ->
            val far = length(px - x, py - y)
            val on = clamp((r - far) * k + 0.5)
            if (on > 0) {
                lower(at, -stands(min(1.0, far / r)) * on)
                if (colour != null) lay(at, on, colour, sheen)
            }
        }
    }
    private inline fun box(x0: Double, y0: Double, x1: Double, y1: Double, run: (at: Int, x: Double, y: Double) -> Unit) {
        val left = max(0, floor(x0 * k + w / 2.0).toInt())
        val top = max(0, floor(y0 * k + h / 2.0).toInt())
        val right = min(w, ceil(x1 * k + w / 2.0).toInt())
        val bottom = min(h, ceil(y1 * k + h / 2.0).toInt())
        for (j in top until bottom) for (i in left until right) run(j * w + i, (i + 0.5 - w / 2.0) / k, (j + 0.5 - h / 2.0) / k)
    }

    private var touched = IntArray(4096)

    /** The cutter goes along these, once: where two cross it is no deeper. */
    private fun cut(strokes: List<Stroke>, wide: Double, deep: Double) {
        val half = wide / 2
        val reach = half + 1 / k
        var count = 0
        for (stroke in strokes) for (s in 0 until stroke.size - 1) {
            val from = stroke[s]
            val to = stroke[s + 1]
            val bx = to.x - from.x
            val by = to.y - from.y
            val long = bx * bx + by * by
            box(min(from.x, to.x) - reach, min(from.y, to.y) - reach, max(from.x, to.x) + reach, max(from.y, to.y) + reach) { at, x, y ->
                val px = x - from.x
                val py = y - from.y
                val t = if (long == 0.0) 0.0 else clamp((px * bx + py * by) / long)
                val d = length(px - bx * t, py - by * t)
                if (d < reach && d < near[at]) {
                    if (near[at] == FAR) {
                        if (count == touched.size) touched = touched.copyOf(count * 2)
                        touched[count++] = at
                    }
                    near[at] = d.toFloat()
                }
            }
        }
        for (i in 0 until count) {
            val at = touched[i]
            val e = half - near[at]
            near[at] = FAR
            if (e > 0) lower(at, deep * roundNosed(e, half))
            lay(at, clamp(e * k + 0.5), colours.ink, Numbers.sheen.ink)
        }
    }

    /** Words in the phone's own face, cut as deep. */
    private fun press(placed: PlacedWords, face: OwnFace) {
        val high = placed.high
        val deep = high * Numbers.cutter.deep

        /** From the words' start and foot. */
        fun there(x: Double, y: Double): Double {
            val i = floor(x * face.k + face.x).toInt()
            val j = floor(y * face.k + face.y).toInt()
            return if (i < 0 || j < 0 || i >= face.wide || j >= face.tall) 0.0 else (face.ink[j * face.wide + i].toInt() and 255) / 255.0
        }
        fun put(i: Int, there: Double) {
            if (there == 0.0) return
            lower(i, deep * there)
            lay(i, smooth(0.25, 0.75, there), colours.ink, Numbers.sheen.ink)
        }
        val over = high * 1.4
        val under = high * 0.5
        when (val on = placed.on) {
            is Straight -> box(on.x - 4, on.y - over, on.x + face.width + 4, on.y + under) { i, x, y -> put(i, there(x - on.x, y - on.y)) }
            is Round -> {
                val along = measuredOn(on.r, on.foot, high)
                val middle = on.at * PI / 180
                val way = if (on.foot) -1 else 1
                val far = on.r + over
                box(-far, -far, far, far) { i, x, y ->
                    val up = (length(x, y) - on.r) * way
                    if (up <= over && up >= -under) {
                        var turn = atan2(y, x) - middle
                        turn -= floor(turn / TURN + 0.5) * TURN
                        put(i, there(turn * along * way + face.width / 2, -up))
                    }
                }
            }
        }
    }

    /** The rolled edge every slab has. Its corners are cut by whoever draws it. */
    private fun roll() {
        val corner = Numbers.slab.corner
        val over = Numbers.slab.over
        val k = points / 1000.0
        val near = ceil((corner + over) * k).toInt()
        for (j in 0 until h) {
            var i = 0
            while (i < w) {
                if (i == near && j > near && j < h - near) i = max(i, w - near)
                val x = abs(i + 0.5 - w / 2.0) / k - w / 2.0 / k + corner
                val y = abs(j + 0.5 - h / 2.0) / k - h / 2.0 / k + corner
                val d = corner - length(max(x, 0.0), max(y, 0.0)) - min(max(x, y), 0.0)
                if (d < over) lower(j * w + i, Numbers.slab.down * (1 - roundNosed(max(0.0, d), over)))
                i++
            }
        }
    }

    private fun shape(): ByteArray {
        val n = Numbers.baked
        val k = points / 1000.0
        val about = blurred(high, w, h, floor(n.open.blur * k + 0.5).toInt())
        val out = ByteArray(w * h * 4)
        for (j in 0 until h) for (i in 0 until w) {
            val at = j * w + i
            val l = if (i > 0) at - 1 else at
            val r = if (i < w - 1) at + 1 else at
            val u = if (j > 0) at - w else at
            val d = if (j < h - 1) at + w else at
            val right = (high[l] - high[r]) * k / (r - l)
            val up = (high[d] - high[u]) * k * w / (d - u)
            val one = n.facing / sqrt(right * right + up * up + 1)
            val sky = clamp(1 - (about[at] - high[at]) / n.open.over, n.open.least, n.open.most)
            out[at * 4] = (floor(right * one + 0.5) + 128).toInt().toByte()
            out[at * 4 + 1] = (floor(up * one + 0.5) + 128).toInt().toByte()
            out[at * 4 + 2] = floor(clamp((high[at] + n.high.under) * n.high.times, 0.0, 255.0) + 0.5).toInt().toByte()
            out[at * 4 + 3] = floor(sky * n.open.times + 0.5).toInt().toByte()
        }
        return out
    }
}

/** Three passes of a box, which are near enough to a gaussian. */
private fun blurred(from: FloatArray, w: Int, h: Int, r: Int): FloatArray {
    var a = from.copyOf()
    var b = FloatArray(from.size)
    val share = 1f / (2 * r + 1)
    repeat(3) {
        for (j in 0 until h) {
            val first = j * w
            val last = first + w - 1
            var sum = a[first].toDouble() * (r + 1)
            for (p in 1..r) sum += a[min(last, first + p)]
            for (at in first..last) {
                b[at] = (sum * share).toFloat()
                sum += a[min(last, at + r + 1)] - a[max(first, at - r)]
            }
        }
        a = b.also { b = a }
        // Down, a row at a time, so that memory is read in order.
        val sum = FloatArray(w)
        for (q in -r..r) {
            val row = q.coerceIn(0, h - 1) * w
            for (i in 0 until w) sum[i] += a[row + i]
        }
        for (j in 0 until h) {
            val add = min(h - 1, j + r + 1) * w
            val off = max(0, j - r) * w
            for (i in 0 until w) {
                b[j * w + i] = sum[i] * share
                sum[i] += a[add + i] - a[off + i]
            }
        }
        a = b.also { b = a }
    }
    return a
}
