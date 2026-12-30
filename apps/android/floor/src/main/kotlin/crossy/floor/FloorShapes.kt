// The shapes: a slab with a rolled edge, and things thrown on a wheel, the table and the crystal, with the shell
// chairs. Each corner is its place, the way it faces, and one number more for the shader.

package crossy.floor

import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin

/** Corners, three to a face, seven numbers each. */
class FloorShape internal constructor(val corners: FloatArray) {
    val count: Int get() = corners.size / WIDE
    fun place(i: Int) = V3(corners[i * WIDE], corners[i * WIDE + 1], corners[i * WIDE + 2])
    fun way(i: Int) = V3(corners[i * WIDE + 3], corners[i * WIDE + 4], corners[i * WIDE + 5])
    fun part(i: Int): Float = corners[i * WIDE + 6]

    /** From the first corner of a part to its last. */
    fun run(part: Float): IntRange {
        val all = (0 until count).filter { part(it) == part }
        return if (all.isEmpty()) IntRange.EMPTY else all.first()..all.last()
    }

    companion object {
        const val WIDE = 7
    }
}

private class Clay {
    private var numbers = FloatArray(4096)
    private var used = 0

    fun put(place: V3, way: V3, part: Float) {
        if (used + FloorShape.WIDE > numbers.size) numbers = numbers.copyOf(numbers.size * 2)
        for (v in floatArrayOf(place.x, place.y, place.z, way.x, way.y, way.z, part)) numbers[used++] = v
    }
    fun fired() = FloorShape(numbers.copyOf(used))
}

object FloorShapes {
    /** A slab's thickness. */
    const val THICK = 0.075f

    /** The table's top, for a radius of one. */
    const val TABLE_TOP = 0.565f

    /** The underside of its rim. */
    const val TABLE_UNDER = 0.455f

    /** The crystal: a straight wall and a shallow dome over that, on a flat foot of radius one. A dome alone keeps
     *  the light it gathers under itself; the wall is what lets the sun out on the far side as a bright line with
     *  its colours at the end. */
    const val CRYSTAL_WALL = 0.85f
    const val CRYSTAL_HIGH = 1.1f

    /** The middle of what is held is this far over the crystal's foot, and it is turned about that. */
    const val MIDDLE = CRYSTAL_HIGH * 0.42f

    /** The ball the dome is cut from. */
    private const val CAP = CRYSTAL_HIGH - CRYSTAL_WALL
    const val BALL_RADIUS = (1 + CAP * CAP) / (2 * CAP)
    const val BALL_MIDDLE = CRYSTAL_HIGH - BALL_RADIUS

    /** Its shoulder: part of a small ring's round, from the wall over to the dome, as a hand would have ground it. Its
     *  middle, out and up, how round it is, and how far over it goes. */
    const val SHOULDER_OUT = 0.955f
    const val SHOULDER_UP = CRYSTAL_WALL - 0.035f
    const val SHOULDER_ROUND = 0.045f
    const val SHOULDER_OVER = 1.12f

    private const val HALF = PI.toFloat() / 2

    private class Ring(val places: List<V3>, val ways: List<V3>, val part: Float)

    /** One across, to be cut to its own size as it is drawn. The number is 0 on top, 1 on the side, 2 beneath. */
    fun slab(): FloorShape {
        val corner = 0.05f
        val roll = 0.02f
        fun ring(inset: Float, z: Float, out: Float, up: Float, part: Float): Ring {
            val places = ArrayList<V3>()
            val ways = ArrayList<V3>()
            for ((k, side) in listOf(V2(1f, 1f), V2(-1f, 1f), V2(-1f, -1f), V2(1f, -1f)).withIndex()) for (step in 0..4) {
                val a = (k + step / 4f) * HALF
                val way = V2(cos(a), sin(a))
                val at = side * (0.5f - corner) + way * (corner - inset)
                places += V3(at.x, at.y, z)
                ways += V3(way.x * out, way.y * out, up).unit
            }
            return Ring(places, ways, part)
        }
        val rings = List(5) { k ->
            val a = k / 4f * HALF
            ring(roll * (1 - sin(a)), -roll * (1 - cos(a)), sin(a), cos(a), 0f)
        } + ring(0f, -roll * 1.1f, 1f, 0f, 1f) + ring(0f, -THICK + 0.012f, 1f, 0f, 1f) + ring(0.012f, -THICK, 0.5f, -1f, 2f)
        val out = Clay()
        val count = rings[0].places.size
        val low = rings.last()
        for (i in 0 until count) {
            val j = (i + 1) % count
            fun put(ring: Ring, k: Int, part: Float) = out.put(ring.places[k], ring.ways[k], part)
            out.put(V3.ZERO, Z, 0f)
            put(rings[0], i, 0f)
            put(rings[0], j, 0f)
            for ((a, b) in rings.zipWithNext()) {
                for ((ring, k) in listOf(a to i, b to i, b to j, a to i, b to j, a to j)) put(ring, k, b.part)
            }
            // Beneath, for when it is turned over.
            val down = V3(0f, 0f, -1f)
            out.put(V3(0f, 0f, -THICK), down, 2f)
            out.put(low.places[j], down, 2f)
            out.put(low.places[i], down, 2f)
        }
        return out.fired()
    }

    /** Thrown on a wheel: a line from its foot to its top, how far from the middle and how high, turned round. A
     *  corner given twice is a sharp one. */
    private fun thrown(line: List<V2>, around: Int, part: (high: Float, far: Float) -> Float): FloorShape {
        val ways = line.indices.map { i ->
            fun next(step: Int): V2 = line.getOrNull(i + step)?.takeIf { it.far(line[i]) > 1e-6f } ?: line[i]
            val d = next(1) - next(-1)
            V2(d.y, -d.x) / max(1e-9f, d.long)
        }
        val out = Clay()
        for (i in 0 until line.size - 1) {
            if (line[i].far(line[i + 1]) <= 1e-6f) continue
            val which = part((line[i].y + line[i + 1].y) / 2, (line[i].x + line[i + 1].x) / 2)
            for (k in 0 until around) {
                fun put(i: Int, k: Int) {
                    val a = k.toFloat() / around * TAU
                    val c = cos(a)
                    val s = sin(a)
                    out.put(V3(line[i].x * c, line[i].x * s, line[i].y), V3(ways[i].x * c, ways[i].x * s, ways[i].y), which)
                }
                put(i, k)
                put(i, k + 1)
                put(i + 1, k + 1)
                put(i, k)
                put(i + 1, k + 1)
                put(i + 1, k)
            }
        }
        return out.fired()
    }

    private fun arc(middle: V2, radius: Float, from: Float, to: Float, steps: Int): List<V2> = (0..steps).map { i ->
        val a = from + (to - from) * i / steps
        middle + V2(cos(a), sin(a)) * radius
    }
    private fun List<V2>.fromTheMiddle() = map { V2(max(0f, it.x), it.y) }

    /** The crew's table on one foot, its radius one. The number is 1 on the top and 2 on the ribbed slope round it. */
    fun table(): FloorShape {
        val foot = listOf(
            V2(0f, 0f), V2(0.52f, 0f), V2(0.52f, 0f), V2(0.53f, 0.02f), V2(0.4f, 0.06f), V2(0.2f, 0.12f), V2(0.12f, 0.22f),
            V2(0.11f, 0.32f), V2(0.17f, 0.4f), V2(0.36f, 0.44f), V2(0.8f, TABLE_UNDER), V2(0.95f, 0.465f),
        )
        val lip = arc(V2(0.975f, 0.49f), 0.025f, -HALF, 0f, steps = 4)
        val slope = listOf(V2(1f, 0.505f), V2(1f, 0.505f), V2(0.935f, TABLE_TOP), V2(0.935f, TABLE_TOP))
        return thrown(foot + lip + slope + V2(0f, TABLE_TOP), around = 120) { high, far ->
            if (high > 0.564f) 1f else if (high > 0.506f && far > 0.93f) 2f else 0f
        }
    }

    /** How high the bell's foot is, whose side has the mark, in its radii; all of the bell; and how far its button goes
     *  down. */
    const val BELL_FOOT = 0.5f
    const val BELL_HIGH = 1.5f
    const val BUTTON_GOES = 0.085f

    /** The bell's foot, its radius one. The number is 1 on its side, for the mark cut into that. */
    fun foot(): FloorShape {
        val h = BELL_FOOT
        val line = listOf(V2(0f, 0f), V2(0.97f, 0f), V2(0.97f, 0f), V2(1f, 0.03f), V2(1f, 0.03f), V2(0.955f, h - 0.07f)) +
            arc(V2(0.885f, h - 0.07f), 0.07f, 0f, HALF, steps = 5) + V2(0.88f, h) + V2(0f, h)
        return thrown(line, around = 72) { high, _ -> if (high > 0.03f && high < h - 0.06f) 1f else 0f }
    }

    /** A low dome with a lip, standing just clear of the foot. The number is 2, which is brass. */
    fun dome(): FloorShape {
        val line = listOf(V2(0.2f, 0f), V2(0.2f, 0.07f), V2(0.2f, 0.07f), V2(0.79f, 0.06f), V2(0.79f, 0.06f)) +
            arc(V2(0.795f, 0.095f), 0.035f, -HALF, 2.1f, steps = 9) + listOf(
                V2(0.768f, 0.14f), V2(0.755f, 0.19f), V2(0.725f, 0.29f), V2(0.665f, 0.4f), V2(0.57f, 0.5f), V2(0.44f, 0.58f), V2(0.28f, 0.63f),
                V2(0.12f, 0.65f), V2(0f, 0.652f),
            )
        return thrown(line.map { it + V2(0f, BELL_FOOT) }, around = 64) { _, _ -> 2f }
    }

    /** A flat button on a pin, up. */
    fun button(): FloorShape {
        val h = BELL_HIGH
        val line = listOf(V2(0.07f, BELL_FOOT + 0.5f), V2(0.07f, h - 0.1f), V2(0.07f, h - 0.1f), V2(0.2f, h - 0.1f)) +
            arc(V2(0.2f, h - 0.06f), 0.04f, -HALF, 1.2f, steps = 5) + V2(0.12f, h - 0.005f) + V2(0f, h)
        return thrown(line, around = 36) { _, _ -> 0f }
    }

    /** How high a mallet is, in its radii, and the one an animal stands on, which has no knob. */
    const val MALLET_KNOB = 0.74f
    const val MALLET_STAND = 0.31f

    /** A mallet for air hockey, its radius one: a low round foot, a band all round the top of that, and a knob to hold it by.
     *  The number is 1 on the band, which has its person's colour. */
    fun mallet(hasKnob: Boolean = true): FloorShape {
        val h = MALLET_KNOB
        val low = listOf(V2(0f, 0f), V2(0.95f, 0f), V2(0.95f, 0f), V2(1f, 0.05f), V2(1f, 0.05f), V2(1f, 0.24f)) +
            arc(V2(0.93f, 0.24f), 0.07f, 0f, HALF, steps = 5) + listOf(V2(0.93f, 0.31f), V2(0.74f, 0.31f), V2(0.74f, 0.31f))
        val stand = listOf(V2(0.7f, 0.29f), V2(0.62f, 0.285f), V2(0f, 0.285f))
        val knob = listOf(V2(0.6f, 0.25f), V2(0.5f, 0.25f), V2(0.44f, 0.3f), V2(0.42f, h - 0.16f)) + arc(V2(0.28f, h - 0.14f), 0.14f, 0.05f, HALF, steps = 6) + V2(0f, h)
        return thrown(low + if (hasKnob) knob else stand, around = 72) { high, far -> if (high > 0.305f && high < 0.315f && far > 0.7f) 1f else 0f }
    }

    /** A brass pin at each side of a goal, its radius one. The number is 2, which is brass. */
    fun post(): FloorShape {
        val h = 2.7f
        val line = listOf(V2(0f, 0f), V2(1f, 0f), V2(1f, 0f), V2(1f, h - 0.7f)) + arc(V2(0.3f, h - 0.7f), 0.7f, 0f, HALF, steps = 8) + V2(0f, h)
        return thrown(line, around = 40) { _, _ -> 2f }
    }

    /** The low wall round a rink of these half sides, in places: thrown clay with a rolled top, with a gap at each end; or,
     *  with [gaps], the two pieces that fill those. It stands on the ground, which is as far under the ice as a slab is
     *  thick. The number is how far round it is (HockeyFence), which each point's height is told by. */
    fun rink(rink: HockeyRink, gaps: Boolean = false): FloorShape {
        val half = FloorHockey.halfOf(rink)
        val corner = (HockeyRink.CORNER / HockeyRink.PER_PLACE).toFloat()
        val high = FloorHockey.WALL_HIGH
        val thick = FloorHockey.WALL_THICK
        val low = -THICK - 0.01f
        val roll = thick * 0.42f
        // Across it, from the ice over the top to the ground outside: how far out and how high, and which way it faces.
        val across = listOf(V2(0f, low) to V2(-1f, 0f), V2(0f, high - roll) to V2(-1f, 0f)) +
            (1..6).map { it / 6f * HALF }.map { a -> V2(roll * (1 - cos(a)), high - roll * (1 - sin(a))) to V2(-cos(a), sin(a)) } +
            (0..6).map { it / 6f * HALF }.map { a -> V2(thick - roll * (1 - sin(a)), high - roll * (1 - cos(a))) to V2(sin(a), cos(a)) } +
            (V2(thick, low) to V2(1f, 0f))
        // Along it, a point of its inside and the way out from there. A gap's wall ends behind a post.
        val ends = (rink.mouth / HockeyRink.PER_PLACE).toFloat() / 2 + 0.055f
        fun straight(a: V2, b: V2, way: V2, n: Int) = (0..n).map { a + (b - a) * (it.toFloat() / n) to way }
        fun round(middle: V2, from: Float) = (0..20).map { k ->
            val a = from - k / 20f * HALF
            val way = V2(cos(a), sin(a))
            middle + way * corner to way
        }
        val lines = if (gaps) {
            listOf(1f, -1f).map { y -> straight(V2(-ends * y, half.y * y), V2(ends * y, half.y * y), V2(0f, y), 16) }
        } else {
            val c = half - V2(corner, corner)
            val right = straight(V2(ends, half.y), V2(c.x, half.y), V2(0f, 1f), 8) + round(c, HALF) + straight(V2(half.x, c.y), V2(half.x, -c.y), V2(1f, 0f), 30) +
                round(V2(c.x, -c.y), 0f) + straight(V2(c.x, -half.y), V2(ends, -half.y), V2(0f, -1f), 8)
            listOf(right, right.map { (at, way) -> V2(-at.x, at.y) to V2(-way.x, way.y) })
        }
        class Corner(val at: V3, val way: V3, val part: Float)
        val out = Clay()

        /** Its corners the way round that has it seen from outside, on either side of the rink. */
        fun face(a: Corner, b: Corner, c: Corner) {
            val isOut = (b.at - a.at).cross(c.at - a.at).dot(a.way + b.way + c.way) >= 0
            for (one in if (isOut) arrayOf(a, b, c) else arrayOf(a, c, b)) out.put(one.at, one.way, one.part)
        }
        for (along in lines) {
            fun corner(i: Int, j: Int): Corner {
                val (on, way) = along[i]
                val (off, faces) = across[j]
                val p = on + way * off.x
                return Corner(V3(p.x, p.y, off.y), V3(way.x * faces.x, way.y * faces.x, faces.y), HockeyFence.around(V2(on.x, -on.y), half))
            }
            for (i in 0 until along.size - 1) for (j in 0 until across.size - 1) {
                face(corner(i, j), corner(i, j + 1), corner(i + 1, j + 1))
                face(corner(i, j), corner(i + 1, j + 1), corner(i + 1, j))
            }
            if (gaps) continue
            // Its ends, each beside a post.
            for (i in listOf(0, along.size - 1)) {
                val way = V3(if (along[i].first.x > 0) -1f else 1f, 0f, 0f)
                fun end(j: Int) = Corner(corner(i, j).at, way, corner(i, 0).part)
                for (j in 1 until across.size - 1) face(end(0), end(j), end(j + 1))
            }
        }
        return out.fired()
    }

    /** The crystal, its shoulder a little rounded. The number is 1 on its foot and 2 on its shoulder. */
    fun crystal(): FloorShape {
        val from = asin((CRYSTAL_WALL - BALL_MIDDLE) / BALL_RADIUS)
        val dome = arc(V2(0f, BALL_MIDDLE), BALL_RADIUS, from, HALF, steps = 28).fromTheMiddle()
        val shoulder = arc(V2(SHOULDER_OUT, SHOULDER_UP), SHOULDER_ROUND, 0f, SHOULDER_OVER, steps = 6)
        val low = listOf(V2(0f, 0f), V2(0.97f, 0f), V2(0.97f, 0f), V2(1f, 0.03f), V2(1f, 0.03f), V2(1f, SHOULDER_UP))
        return thrown(low + shoulder + dome.drop(2), around = 112) { high, far ->
            if (high <= 0 && far < 0.98f) 1f else if (high > CRYSTAL_WALL - 0.045f && far > 0.95f) 2f else 0f
        }
    }

    /** What lies on the crystal's foot, toward whoever has it turned over: a square as large as the foot, its corners out over
     *  the rim. The number is 3. */
    fun plate(): FloorShape {
        val out = Clay()
        for (at in listOf(V2(-1f, -1f), V2(-1f, 1f), V2(1f, 1f), V2(-1f, -1f), V2(1f, 1f), V2(1f, -1f))) {
            out.put(V3(at.x, at.y, -0.004f), V3(0f, 0f, -1f), 3f)
        }
        return out.fired()
    }

    /** A shell chair, its back to -y, about one across. The number is 1 on its seat and 2 on its lip. */
    fun chair(): FloorShape {
        val out = Clay()
        fun three(p: V3, q: V3, r: V3, part: Float) {
            val way = (q - p).cross(r - p)
            if (way.long <= 1e-9f) return
            for (corner in listOf(p, q, r)) out.put(corner, way.unit, part)
        }
        fun four(a: V3, b: V3, c: V3, d: V3, part: Float) {
            three(a, b, c, part)
            three(a, c, d, part)
        }
        // Round from one arm to the other by the back, which is the highest.
        val n = 40
        fun line(i: Int): List<V3> {
            val u = i.toFloat() / n * 2 - 1
            val a = -HALF + u * 2.25f
            val high = 0.34f + 0.42f * max(0f, cos(u * HALF)).pow(0.8f)
            return listOf(
                V2(0.3f, 0f), V2(0.44f, 0.12f), V2(0.49f, high * 0.7f), V2(0.5f, high), V2(0.465f, high + 0.03f), V2(0.43f, high), V2(0.4f, 0.3f),
            ).map { V3(cos(a) * it.x, sin(a) * it.x, it.y) }
        }
        for (i in 0 until n) {
            val a = line(i)
            val b = line(i + 1)
            for (k in 0 until a.size - 1) four(a[k], b[k], b[k + 1], a[k + 1], if (k == 3 || k == 4) 2f else 0f)
        }
        for (i in 0 until n) {
            fun rim(k: Int, r: Float, z: Float): V3 {
                val a = k.toFloat() / n * TAU
                return V3(cos(a) * r, sin(a) * r, z)
            }
            four(rim(i, 0.3f, 0f), rim(i + 1, 0.3f, 0f), rim(i + 1, 0.44f, 0.2f), rim(i, 0.44f, 0.2f), 0f)
            four(rim(i, 0.44f, 0.2f), rim(i + 1, 0.44f, 0.2f), rim(i + 1, 0.4f, 0.27f), rim(i, 0.4f, 0.27f), 1f)
            four(V3(0f, 0f, 0.25f), rim(i, 0.4f, 0.27f), rim(i + 1, 0.4f, 0.27f), V3(0f, 0f, 0.25f), 1f)
        }
        return out.fired()
    }
}
