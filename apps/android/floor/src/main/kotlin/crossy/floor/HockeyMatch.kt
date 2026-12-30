// A match: first to five, whoever let the goal in serves, and seven seconds in one half gives the glass to the other.
// Nothing is on a clock, and nothing moves until somebody serves. Physics goes in steps of one length, and what is drawn
// is between two of them. The twin of iOS HockeyMatch. Pure.

package crossy.floor

import kotlin.math.max
import kotlin.math.min
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

@Serializable
data class HockeyScore(val mine: Int = 0, val theirs: Int = 0)

sealed interface HockeyEvent {
    /** By whose mallet, and how hard, 0 to 1. */
    data class Hit(val force: Float, val by: HockeySide) : HockeyEvent

    /** -1 the left wall, 1 the right one, 0 an end. */
    data class Wall(val force: Float, val side: Int) : HockeyEvent

    /** Off a post. */
    data class Miss(val force: Float) : HockeyEvent

    /** Into the goal at this end. */
    data class Goal(val at: HockeySide) : HockeyEvent

    /** It has been too long in one half, and goes over. */
    data object Over : HockeyEvent
}

/** The glass as it goes over the line: all that either half is ever told of the other. [time]: when, in seconds of the
 *  match. */
@Serializable
internal class HockeyCrossing(var x: Double = 0.0, var y: Double = 0.0, var dx: Double = 0.0, var dy: Double = 0.0, var time: Double = 0.0)

/** One half of the ice, worked out by itself with its own mallet. The glass is in it or it is not, and only this half says
 *  whether it went into this end's goal. */
@Serializable
internal class HockeyHalf(private val side: HockeySide, private val rink: HockeyRink) {
    var hasPuck = false
        private set

    /** Of no meaning without [hasPuck]. */
    val puck = HockeyPuck(0.0, 0.0, 0.0, 0.0)

    fun put(x: Double, y: Double, dx: Double, dy: Double) {
        puck.put(x, y, dx, dy)
        hasPuck = true
    }
    fun empty() {
        hasPuck = false
    }
    fun take(crossing: HockeyCrossing) = put(crossing.x, crossing.y, crossing.dx, crossing.dy)

    /** One step. True when the glass has gone over the line and is no longer here, with how it went in [crossing]. */
    fun step(mallet: HockeyMallet, dt: Double, time: Double, knocks: HockeyKnocks, crossing: HockeyCrossing): Boolean {
        if (!hasPuck) return false
        puck.step(mallet, null, rink, dt, knocks)
        val way = if (side == HockeySide.NEAR) -1 else 1
        if (puck.goal != null || (puck.y - rink.middleY) * way <= 0 || puck.dy * way <= 0) return false
        crossing.x = puck.x
        crossing.y = puck.y
        crossing.dx = puck.dx
        crossing.dy = puck.dy
        crossing.time = time
        hasPuck = false
        return true
    }
}

/** All of a match is in this one thing. It can be put away, written down and gone on with exactly as it was. */
@Serializable
class HockeyMatch private constructor(val rink: HockeyRink, private var mind: HockeyMind) {
    constructor(rink: HockeyRink, style: HockeyStyle, seed: Int) : this(rink, HockeyMind(style, rink, seed)) {
        // Here and not among the rest, which is gone through again when a match is read.
        near.put(rink.middleX, rink.serve(HockeySide.NEAR), 0.0, 0.0)
    }

    /** Where everything is drawn, in the rink's points: the glass, and how far down that is when [glassZ] is less than
     *  nothing, and the two mallets. */
    @Serializable
    data class Shown(
        var glassX: Double, var glassY: Double, var glassZ: Double, var mineX: Double, var mineY: Double, var theirsX: Double, var theirsY: Double,
    ) {
        internal fun take(o: Shown) {
            glassX = o.glassX
            glassY = o.glassY
            glassZ = o.glassZ
            mineX = o.mineX
            mineY = o.mineY
            theirsX = o.theirsX
            theirsY = o.theirsY
        }
    }

    var score = HockeyScore()
        private set

    /** Whoever has five. The next hit begins again. */
    var winner: HockeySide? = null
        private set
    private val near = HockeyHalf(HockeySide.NEAR, rink)
    private val far = HockeyHalf(HockeySide.FAR, rink)

    /** Whose half the glass is in. */
    private var owner = HockeySide.NEAR

    /** Seconds of play so far. */
    private var time = 0.0

    /** Somebody has hit it since the match began. */
    var hasBegun = false
        private set
    internal val mine = HockeyMallet(rink.middleX, rink.bottom - own.near)

    /** The glass lies there to be served, and has not been. */
    private var isToServe = true
    private var serves = HockeySide.NEAR

    /** Seconds until the glass is there again. */
    private var waits = 0.0
    var isHandDown = true

    private var aimX = mine.x
    private var aimY = mine.y
    private var left = 0.0
    private var beforeX = rink.middleX
    private var beforeY = rink.serve(HockeySide.NEAR)
    private var half = HockeySide.NEAR
    private var since = 0.0
    private var alone = 0.0

    val shown = Shown(rink.middleX, rink.serve(HockeySide.NEAR), 0.0, mine.x, mine.y, mind.mallet.x, mind.mallet.y)

    @Transient private val events = ArrayList<HockeyEvent>()
    @Transient private val was = Shown(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    @Transient private val found = HockeyWall()
    @Transient private val knocks = HockeyKnocks()
    @Transient private val crossing = HockeyCrossing()

    // Where the finger has been since the last frame, and when, for the mallet to go all of that way.
    @Transient private val trail = DoubleArray(TRAIL * 3)
    @Transient private var trails = 0

    /** The glass, in whichever half has it. */
    internal val puck: HockeyPuck get() = (if (owner == HockeySide.NEAR) near else far).puck
    private fun put(x: Double, y: Double, dx: Double, dy: Double, side: HockeySide) {
        near.empty()
        far.empty()
        (if (side == HockeySide.NEAR) near else far).put(x, y, dx, dy)
        owner = side
    }

    val isBetween: Boolean get() = waits > 0

    /** Whether somebody else may have the far end now: between two points, or while the reader is to serve. */
    val canSeat: Boolean get() = isBetween || isWaiting

    /** An animal that plays like this has the far end from here, in a match of its own that the reader serves. False in the
     *  middle of a point. The mallet stays where it is. */
    fun seat(style: HockeyStyle): Boolean {
        if (!canSeat) return false
        val seed = (time / HockeyRink.STEP).toInt() * 7919 + 17
        mind = HockeyMind(style, rink, seed, mind.mallet.x, mind.mallet.y)
        score = HockeyScore()
        winner = null
        hasBegun = false
        serves = HockeySide.NEAR
        return true
    }

    /** A call has come, or the phone is locked: nothing moves until there is a hand on it again. */
    fun stop() {
        alone = own.rests
    }

    /** The glass lies still until the reader hits it. */
    internal val isWaiting: Boolean get() = isToServe && waits <= 0 && serves == HockeySide.NEAR

    /** The glass lies still, or as good as. */
    internal val isStill: Boolean get() = waits <= 0 && puck.speed < 30
    private val theirs: HockeyMallet get() = mind.mallet

    // Under a hand

    /** The mallet is to be here, and is there at the next frame. [time], in seconds, for a finger that is told of more than
     *  once in a frame: the mallet goes by every place it was at, each at its time. */
    fun point(x: Double, y: Double, time: Double = Double.NaN) {
        rink.keep(x, y, HockeySide.NEAR, found)
        aimX = found.atX
        aimY = found.atY
        if (trails == TRAIL) {
            // More than a frame ever has. The oldest is let go.
            trail.copyInto(trail, 0, 3, TRAIL * 3)
            trails--
        }
        trail[trails * 3] = aimX
        trail[trails * 3 + 1] = aimY
        trail[trails * 3 + 2] = time
        trails++
    }

    /** It is put down here, and hits nothing on the way. */
    fun place(x: Double, y: Double) {
        rink.keep(x, y, HockeySide.NEAR, found)
        aimX = found.atX
        aimY = found.atY
        mine.put(aimX, aimY)
        shown.mineX = aimX
        shown.mineY = aimY
        trails = 0
    }
    fun takeEvents(): List<HockeyEvent> = if (events.isEmpty()) emptyList() else events.toList().also { events.clear() }
    internal fun clearEvents() = events.clear()

    /** The glass is here and goes like this. */
    internal fun start(x: Double, y: Double, dx: Double, dy: Double) {
        half = if (y > rink.middleY) HockeySide.NEAR else HockeySide.FAR
        put(x, y, dx, dy, half)
        beforeX = x
        beforeY = y
        isToServe = false
        waits = 0.0
        since = 0.0
        hasBegun = true
        shown.glassX = x
        shown.glassY = y
        shown.glassZ = 0.0
    }

    // Time

    /** So much time goes by. False when nothing has moved, and there is nothing more to draw. */
    fun advance(seconds: Double): Boolean {
        alone = if (isHandDown || (isWaiting && alone < own.rests)) 0.0 else alone + seconds
        if (alone >= own.rests) return false
        left += min(seconds, 0.05)
        val n = (left / HockeyRink.STEP + 1e-9).toInt()
        left -= n * HockeyRink.STEP
        was.take(shown)
        val fromX = mine.x
        val fromY = mine.y
        var moves = false
        for (i in 1..n) {
            along(i.toDouble() / n, fromX, fromY)
            mine.move(found.atX, found.atY, HockeyRink.STEP)
            moves = tick() || moves
        }
        if (n > 0) trails = 0
        show()
        return moves || shown != was
    }

    /** Where the mallet is this far through the frame, on the way the finger went. */
    private fun along(share: Double, fromX: Double, fromY: Double) {
        var x = fromX
        var y = fromY
        val last = trails - 1
        if (share >= 1 || last < 0) return found.at(aimX, aimY)
        // How long the finger took from where the mallet was to where it is now. Told of once, or at no time, it went straight.
        val until = trail[last * 3 + 2]
        val each = if (last > 0) (until - trail[2]) / last else Double.NaN
        if (!(each > 0)) return found.at(fromX + (aimX - fromX) * share, fromY + (aimY - fromY) * share)
        val began = trail[2] - each
        val now = began + (until - began) * share
        var then = began
        for (i in 0..last) {
            val at = trail[i * 3 + 2]
            if (at >= now && at > then) {
                val part = (now - then) / (at - then)
                return found.at(x + (trail[i * 3] - x) * part, y + (trail[i * 3 + 1] - y) * part)
            }
            x = trail[i * 3]
            y = trail[i * 3 + 1]
            then = at
        }
        found.at(x, y)
    }
    private fun HockeyWall.at(x: Double, y: Double) {
        atX = x
        atY = y
    }

    /** One step. Whether anything goes on by itself. */
    private fun tick(): Boolean {
        val dt = HockeyRink.STEP
        time += dt
        beforeX = puck.x
        beforeY = puck.y
        mind.ahead = score.theirs - score.mine
        if (waits > 0) {
            waits -= dt
            mind.wait(dt)
            if (waits <= 0) serve()
            return true
        }
        var moves = false
        if (isWaiting) moves = mind.wait(dt) else mind.step(puck, dt)
        knocks.clear()
        val hitter = owner
        val isNear = hitter == HockeySide.NEAR
        // What goes over the line is all the other half is told.
        if ((if (isNear) near else far).step(if (isNear) mine else theirs, dt, time, knocks, crossing)) {
            (if (isNear) far else near).take(crossing)
            owner = if (isNear) HockeySide.FAR else HockeySide.NEAR
        }
        tell(hitter)
        puck.goal?.let { return into(it) }
        if (isWaiting) return moves || mine.speed > 1 || puck.speed != 0.0
        timeHalf(dt)
        return true
    }
    private fun force(v: Double): Float = min(1.0, v / 1700 / rink.pace).toFloat()
    private fun tell(by: HockeySide) {
        if (knocks.mallet > 0 && isToServe) {
            isToServe = false
            hasBegun = true
            since = 0.0
            if (winner != null) {
                winner = null
                score = HockeyScore()
            }
        }
        if (knocks.mallet > 25) events += HockeyEvent.Hit(force(knocks.mallet), by)
        if (knocks.wall > 25) events += HockeyEvent.Wall(force(knocks.wall), knocks.side)
        if (knocks.post > 25) events += HockeyEvent.Miss(force(knocks.post))
    }
    private fun into(goal: HockeySide): Boolean {
        score = if (goal == HockeySide.FAR) score.copy(mine = score.mine + 1) else score.copy(theirs = score.theirs + 1)
        waits = own.between
        serves = goal
        events += HockeyEvent.Goal(goal)
        if (max(score.mine, score.theirs) >= own.wins) {
            winner = if (goal == HockeySide.FAR) HockeySide.NEAR else HockeySide.FAR
            // Whoever is here hits it when they want another.
            serves = HockeySide.NEAR
        }
        return true
    }
    private fun timeHalf(dt: Double) {
        val now = if (puck.y > rink.middleY) HockeySide.NEAR else HockeySide.FAR
        if (now != half) {
            half = now
            since = 0.0
        }
        since += dt
        if (since <= own.tooLong) return
        waits = own.between
        serves = if (now == HockeySide.NEAR) HockeySide.FAR else HockeySide.NEAR
        events += HockeyEvent.Over
    }
    private fun serve() {
        waits = 0.0
        var x = rink.middleX
        val y = rink.serve(serves)
        // Never under a mallet that is there already.
        x = besides(mine, x, y)
        x = besides(theirs, x, y)
        put(x, y, 0.0, 0.0, serves)
        beforeX = x
        beforeY = y
        isToServe = true
        half = serves
        since = 0.0
        alone = 0.0
    }
    private fun besides(mallet: HockeyMallet, x: Double, y: Double): Double {
        val room = HockeyPuck.RADIUS + HockeyMallet.RADIUS + 4
        if (lengthOf(x - mallet.x, y - mallet.y) >= room) return x
        return mallet.x + if (mallet.x > rink.middleX) -room - 8 else room + 8
    }

    private fun show() {
        shown.mineX = mine.x
        shown.mineY = mine.y
        shown.theirsX = theirs.x
        shown.theirsY = theirs.y
        if (waits > 0) return showBetween()
        var x = beforeX + (puck.x - beforeX) * (left / HockeyRink.STEP)
        var y = beforeY + (puck.y - beforeY) * (left / HockeyRink.STEP)
        // A mallet is drawn where the finger is, and the glass never in it.
        for (mallet in 0..1) {
            val mx = if (mallet == 0) shown.mineX else shown.theirsX
            val my = if (mallet == 0) shown.mineY else shown.theirsY
            val far = lengthOf(x - mx, y - my)
            val room = HockeyPuck.RADIUS + HockeyMallet.RADIUS
            if (far >= room || far <= 0.01) continue
            x = mx + (x - mx) / far * room
            y = my + (y - my) / far * room
        }
        shown.glassX = x
        shown.glassY = y
        shown.glassZ = 0.0
    }
    private fun showBetween() {
        val gone = own.between - waits
        if (gone >= own.falls) {
            val up = max(0.0, 1 - waits / own.comes)
            shown.glassX = rink.middleX
            shown.glassY = rink.serve(serves)
            shown.glassZ = -DEEP * (1 - up * up * (3 - 2 * up))
            return
        }
        // Down in the middle of the goal, or where it lies.
        val along = gone / own.falls
        var x = puck.x
        var y = puck.y
        val goal = puck.goal
        if (goal != null) {
            val soon = min(1.0, along * 2.5)
            val end = if (goal == HockeySide.FAR) rink.top - own.past else rink.bottom + own.past
            y += (end - y) * soon
            x += ((x + puck.dx * 0.04).coerceIn(rink.middleX - 56, rink.middleX + 56) - x) * soon
        }
        shown.glassX = x
        shown.glassY = y
        shown.glassZ = -DEEP * along * along
    }

    companion object {
        private val own = HockeyNumbers.own.match

        /** How far down under the ice it goes, in a goal and to be served. */
        internal val DEEP: Double = own.deep

        /** Places of a finger kept for one frame. A slow frame of a screen that is felt 480 times a second has 24. */
        private const val TRAIL = 32
    }
}

/** A match with whoever it is against, put away to be gone on with. [kind]: the animal, by the title it stands for. */
@Serializable
class HockeyStopped(val kind: String?, val match: HockeyMatch)
