// The way into air hockey (design/crews/AIR-HOCKEY.md). The floor makes the first move, in answer to a flick of the glass:
// a piece of the rink's wall meets it wherever it meets the edge, until the wall is whole, and an animal comes to the
// table with two mallets. What to do next is a thing in plain sight, a mallet to be taken. The twin of iOS HockeyDoor and
// HockeyFence. Pure.

package crossy.floor

import kotlin.math.IEEErem
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

class HockeyDoors internal constructor() {
    /** Whether there is any air hockey here at all. Whoever turned it off has neither wall nor mallets. */
    var isOn = false
        internal set

    /** The mallets have come to this person's tables on this phone, and stay. */
    var isOut = false
        internal set

    /** What the next match's chance begins from. */
    var seed = 1

    /** Seconds, by a clock that somebody else keeps. Nothing is drawn while nothing moves, so frames cannot be counted. */
    internal var clock = 0.0
        private set

    /** It is so late now, by a clock that goes on from here and is told before every frame and every finger. */
    fun elapse(to: Double) {
        isTold = true
        clock = max(clock, to)
    }
    private var isTold = false

    /** A frame has gone by, for a floor whose clock nobody tells. */
    internal fun elapse(dt: Float) {
        if (!isTold) clock += dt
    }

    // A flick, and not a drag. A finger that brings the glass to a puzzle slows down there. One that flicks it leaves while
    // it is still going: so fast, in points a second, and at no less than such a share of the fastest it went, told over so
    // many seconds.

    private class Place(val at: V2, val time: Double)
    private val trail = ArrayDeque<Place>()
    private var fastest = 0f

    /** Whether the glass goes on by one now. */
    internal var isFlicked = false
        private set

    /** Somebody has flicked it, and the mallets have still to come. */
    internal var isInvited = false

    internal fun handComes() {
        trail.clear()
        fastest = 0f
        isFlicked = false
    }

    /** The finger is here, in points. */
    internal fun handGoes(p: V2) {
        if (!isOn) return
        trail.addLast(Place(p, clock))
        while (trail.size > 2 && clock - trail[1].time >= FLICK.over) trail.removeFirst()
        val first = trail.first()
        if (clock - first.time < FLICK.over * 0.6) return
        fastest = max(fastest, p.far(first.at) / (clock - first.time).toFloat())
    }

    /** It lets go at so many points a second. Whether that was a flick. */
    internal fun handLeaves(speed: Float): Boolean {
        isFlicked = isOn && speed >= FLICK.least && speed >= fastest * FLICK.share
        return isFlicked
    }

    private companion object {
        val FLICK = HockeyNumbers.own.door.flick
    }
}

/** The rink's wall as it shows itself: wherever a flicked glass meets the edge a piece of it is up, and longer each time,
 *  until it is whole. It stands round all of the floor that is in view, where the rink's own will be on the screen.
 *  [half]: half its sides inside, in places. */
class HockeyFence internal constructor(internal val middle: V2, val half: V2, rink: HockeyRink) {
    /** Half the sides of the rink it is a likeness of, in that one's points. */
    private val like = V2(rink.halfWidth.toFloat(), rink.halfLength.toFloat())
    internal var count = 0
        private set

    /** How high each cell is, 0 to 1, and is to be, and how long it waits before that. */
    internal val heights = FloatArray(CELLS)
    private val to = FloatArray(CELLS)
    private val after = FloatArray(CELLS)
    internal var isSinking = false
        private set
    private var last = 0f

    /** When the glass came to rest with it standing. */
    internal var restsSince: Double? = null

    /** A piece is up already for a glass on its way. */
    private var isExpecting = false
    internal var isAnswered = false

    internal val isWhole: Boolean get() = !isSinking && to.none { it == 0f }

    /** How much of the way round is up, or on its way there. */
    internal val share: Float get() = to.sum() / CELLS

    /** Seconds it stands once the glass is still: longer the more there is of it. */
    internal val holds: Float get() = if (isWhole) WAITS else min(3.5f, 1 + 0.4f * count)

    private fun around(p: V2): Float = around(((p - middle) / half).let { V2(it.x * like.x, it.y * like.y) }, like)

    private fun lift(piece: Float, place: Float) {
        for (i in to.indices) {
            val far = abs((i.toFloat() / CELLS - place).IEEErem(1f))
            if ((far > piece / 2 + 1e-4f && piece < 1) || to[i] != 0f) continue
            // It comes up from where the glass is, outward.
            to[i] = 1f
            after[i] = far * 1.1f
        }
        last = place
        isSinking = false
    }

    /** The glass is about to meet the edge here. */
    internal fun expect(p: V2) {
        if (isExpecting) return
        isExpecting = true
        lift(PIECES[0], around(p))
    }

    /** It has met it. */
    internal fun raise(p: V2) {
        lift(PIECES[min(count, PIECES.size - 1)], around(p))
        count++
        isExpecting = false
        restsSince = null
    }
    internal fun sink() {
        isSinking = true
        for (i in to.indices) {
            to[i] = 0f
            after[i] = (0.5f - abs((i.toFloat() / CELLS - last).IEEErem(1f))) * 0.5f
        }
    }
    internal val isDown: Boolean get() = isSinking && heights.none { it > 0.004f }

    /** Whether any of it still moves. */
    internal fun step(dt: Float): Boolean {
        var isBusy = false
        for (i in heights.indices) {
            if (heights[i] == to[i]) continue
            isBusy = true
            after[i] -= dt
            if (after[i] > 0) continue
            heights[i] = if (to[i] > 0) (if (heights[i] > 0.995f) 1f else ease(heights[i], 1f, 24f, dt)) else max(0f, heights[i] - dt / 0.5f)
        }
        return isBusy
    }

    /** The same with its ends let down to the ground, as it is drawn. */
    internal fun profile(into: FloatArray) {
        for (i in 0 until CELLS) {
            var sum = 0f
            for (by in -3..3) sum += heights[(i + by + CELLS) % CELLS]
            val k = sum / 7
            into[i] = k * k * (3 - 2 * k)
        }
    }

    companion object {
        /** Cells round it, each with a height of its own. */
        const val CELLS = 160

        /** How much of the way round each bounce raises, so that the last always closes it wherever they were. A throw meets
         *  the edge once or twice, so this many are four or five throws, a dozen seconds; and three are not enough to be more
         *  than an accident. */
        private val PIECES = HockeyNumbers.own.door.pieces
        internal val BOUNCES = PIECES.size

        /** Seconds it is left alone, whole, before it goes down. */
        internal val WAITS = HockeyNumbers.own.door.stands

        /** How far round a rink a point of its wall is, 0 to 1, from the near end's left corner. [half] is half its sides. */
        internal fun around(p: V2, half: V2): Float {
            val q = p / half
            val most = max(max(abs(q.x), abs(q.y)), 1e-5f)
            val x = q.x / most
            val y = q.y / most
            val all = 4 * (half.x + half.y)
            if (y >= 1 - 1e-5f) return (x + 1) * half.x / all
            if (x >= 1 - 1e-5f) return (2 * half.x + (1 - y) * half.y) / all
            if (y <= -1 + 1e-5f) return (2 * half.x + 2 * half.y + (1 - x) * half.x) / all
            return min(1 - 1e-6f, (4 * half.x + 2 * half.y + (y + 1) * half.y) / all)
        }
    }
}

/** The edge as a flicked glass finds it: a rounded box, and how far outside it a point is. */
internal class HockeyEdge(val middle: V2, val half: V2, private val corner: Float) {
    /** How far outside the edge the point last asked about was, its [radius] and all: less than nothing for one inside. */
    var far = 0f
        private set

    fun outside(p: V2, radius: Float): V2 {
        val half = V2(max(half.x - radius, 0.05f), max(half.y - radius, 0.05f))
        val r = min(max(corner - radius, 0.02f), min(half.x, half.y))
        val d = p - middle
        val sx = if (d.x < 0) -1f else 1f
        val sy = if (d.y < 0) -1f else 1f
        val qx = abs(d.x) - (half.x - r)
        val qy = abs(d.y) - (half.y - r)
        if (qx > 0 && qy > 0) {
            val long = max(V2(qx, qy).long, 1e-6f)
            far = long - r
            return V2(sx * qx / long, sy * qy / long)
        }
        far = max(qx, qy) - r
        return if (qx > qy) V2(sx, 0f) else V2(0f, sy)
    }
}
