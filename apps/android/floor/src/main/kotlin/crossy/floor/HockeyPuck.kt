// The glass as a puck, and the mallets that hit it. A step finds where the two meet on the way and goes on from there, so
// nothing passes through anything however fast. The twin of iOS HockeyPuck. Pure.

package crossy.floor

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

/** What was met in a step, by how fast. */
internal class HockeyKnocks {
    var wall = 0.0

    /** Which wall: -1 the left one, 1 the right one, 0 an end. */
    var side = 0
    var post = 0.0

    /** By a mallet. */
    var mallet = 0.0

    fun clear() {
        wall = 0.0
        side = 0
        post = 0.0
        mallet = 0.0
    }
}

@Serializable
class HockeyMallet internal constructor(var x: Double, var y: Double) {
    /** Where it was before this step. */
    internal var wasX = x
    internal var wasY = y
    internal var dx = 0.0
    internal var dy = 0.0
    internal val speed: Double get() = lengthOf(dx, dy)

    /** Put down here, and it hits nothing on the way. */
    internal fun put(x: Double, y: Double) {
        this.x = x
        this.y = y
        wasX = x
        wasY = y
        dx = 0.0
        dy = 0.0
    }

    /** To exactly here in one step. A finger's speed is a little uneven, so what it gives the glass is evened out. */
    internal fun move(toX: Double, toY: Double, dt: Double) {
        wasX = x
        wasY = y
        x = toX
        y = toY
        val by = 1 - exp(-dt / own.evens)
        dx += ((x - wasX) / dt - dx) * by
        dy += ((y - wasY) / dt - dy) * by
        val fast = speed
        if (fast > own.fastest) {
            dx *= own.fastest / fast
            dy *= own.fastest / fast
        }
    }

    companion object {
        private val own = HockeyNumbers.own.mallet
        val RADIUS: Double = own.radius
    }
}

@Serializable
internal class HockeyPuck(var x: Double, var y: Double, var dx: Double, var dy: Double) {
    /** The end whose goal it has gone into. */
    var goal: HockeySide? = null
    val speed: Double get() = lengthOf(dx, dy)

    fun put(x: Double, y: Double, dx: Double, dy: Double) {
        this.x = x
        this.y = y
        this.dx = dx
        this.dy = dy
        goal = null
    }
    fun put(as_: HockeyPuck) {
        put(as_.x, as_.y, as_.dx, as_.dy)
        goal = as_.goal
    }

    // Where it is on its way to in this step, and what it is told of the wall and of a meeting.
    @Transient private var toX = 0.0
    @Transient private var toY = 0.0
    @Transient private val met = HockeyWall()

    fun step(one: HockeyMallet?, two: HockeyMallet?, rink: HockeyRink, dt: Double, knocks: HockeyKnocks) {
        if (goal != null) return
        val fast = speed
        if (fast > 0) {
            val dragged = fast * exp(-own.drag * dt)
            val gripped = own.grip * rink.pace * dt
            val k = max(0.0, dragged - gripped) / fast
            dx *= k
            dy *= k
        }
        toX = x + dx * dt
        toY = y + dy * dt
        if (one != null) hit(one, rink, dt, knocks)
        if (two != null) hit(two, rink, dt, knocks)
        x = toX
        y = toY
        meetWalls(rink, knocks)
        if (one != null) slipOut(one, rink)
        if (two != null) slipOut(two, rink)
    }

    private fun hit(mallet: HockeyMallet, rink: HockeyRink, dt: Double, knocks: HockeyKnocks) {
        if (!meets(mallet)) return
        val along = met.out
        val nx = met.wayX
        val ny = met.wayY
        val into = (dx - mallet.dx) * nx + (dy - mallet.dy) * ny
        if (into < 0) {
            dx -= nx * (1 + own.mallet) * into
            dy -= ny * (1 + own.mallet) * into
            knocks.mallet = max(knocks.mallet, -into)
            val now = speed
            val most = own.fastest * rink.pace
            if (now > most) {
                dx *= most / now
                dy *= most / now
            }
        }
        // On from where they met with what is left of the step, and never left inside the mallet.
        toX = x + (toX - x) * along + dx * dt * (1 - along)
        toY = y + (toY - y) * along + dy * dt * (1 - along)
        val offX = toX - mallet.x
        val offY = toY - mallet.y
        val far = lengthOf(offX, offY)
        if (far >= REACH) return
        toX = mallet.x + (if (far < 1e-6) nx else offX / far) * (REACH + 0.01)
        toY = mallet.y + (if (far < 1e-6) ny else offY / far) * (REACH + 0.01)
    }

    /** Whether they meet in this step; and in [met] how far along it, and which way that pushes the glass. */
    private fun meets(mallet: HockeyMallet): Boolean {
        val ax = x - mallet.wasX
        val ay = y - mallet.wasY
        val bx = (toX - x) - (mallet.x - mallet.wasX)
        val by = (toY - y) - (mallet.y - mallet.wasY)
        val c = ax * ax + ay * ay - REACH * REACH
        var along = -1.0
        if (c <= 0) {
            along = 0.0
        } else {
            val aa = bx * bx + by * by
            val bb = ax * bx + ay * by
            val d = bb * bb - aa * c
            if (aa > 0 && bb < 0 && d >= 0) along = (-bb - sqrt(d)) / aa
            if (along > 1) return false
        }
        if (along < 0) return false
        val nx = ax + bx * along
        val ny = ay + by * along
        val long = max(lengthOf(nx, ny), 1e-9)
        met.out = along
        met.wayX = nx / long
        met.wayY = ny / long
        return true
    }

    private fun meetWalls(rink: HockeyRink, knocks: HockeyKnocks) {
        if (rink.isOpen(x, y)) {
            if (y < rink.top - HockeyRink.GOES) goal = HockeySide.FAR else if (y > rink.bottom + HockeyRink.GOES) goal = HockeySide.NEAR
            if (goal != null) return
            for (side in -1..1 step 2) {
                meetPost(rink.post(side), rink.top, knocks)
                meetPost(rink.post(side), rink.bottom, knocks)
            }
            return
        }
        // In a corner it may meet two.
        repeat(2) {
            rink.wall(x, y, met)
            val over = met.out + RADIUS
            if (over <= 0) return
            x -= met.wayX * over
            y -= met.wayY * over
            val into = dx * met.wayX + dy * met.wayY
            if (into > 0) {
                dx -= met.wayX * (1 + own.wall) * into
                dy -= met.wayY * (1 + own.wall) * into
                if (into > knocks.wall) {
                    knocks.wall = into
                    knocks.side = if (abs(met.wayX) > 0.5) (if (met.wayX > 0) 1 else -1) else 0
                }
            }
        }
    }
    private fun meetPost(postX: Double, postY: Double, knocks: HockeyKnocks) {
        val offX = x - postX
        val offY = y - postY
        val far = lengthOf(offX, offY)
        val room = RADIUS + HockeyRink.POST
        if (far >= room || far <= 1e-6) return
        val nx = offX / far
        val ny = offY / far
        x = postX + nx * room
        y = postY + ny * room
        val into = dx * nx + dy * ny
        if (into >= 0) return
        dx -= nx * (1 + own.wall) * into
        dy -= ny * (1 + own.wall) * into
        knocks.post = max(knocks.post, -into)
    }

    /** Pressed between a mallet and the wall it slips out along the wall, to whichever side is nearer. */
    private fun slipOut(mallet: HockeyMallet, rink: HockeyRink) {
        val offX = x - mallet.x
        val offY = y - mallet.y
        if (lengthOf(offX, offY) >= REACH - 0.02 || goal != null) return
        val from = atan2(offY, offX)
        for (i in 1..90) for (side in -1..1 step 2) {
            val a = from + side * i * PI / 90
            val atX = mallet.x + cos(a) * (REACH + 0.01)
            val atY = mallet.y + sin(a) * (REACH + 0.01)
            rink.wall(atX, atY, met)
            if (met.out + RADIUS > 0.05) continue
            val wayX = atX - x
            val wayY = atY - y
            val long = max(lengthOf(wayX, wayY), 1e-9)
            // It leaves the way it slipped, at a modest speed.
            val fast = min(own.slips.most, max(own.slips.least, speed * own.slips.share))
            dx = wayX / long * fast
            dy = wayY / long * fast
            x = atX
            y = atY
            return
        }
    }

    companion object {
        private val own = HockeyNumbers.own.glass
        val RADIUS: Double = own.radius
        private val REACH = RADIUS + HockeyMallet.RADIUS
    }
}
