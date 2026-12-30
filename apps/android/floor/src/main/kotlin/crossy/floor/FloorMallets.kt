// The two mallets as furniture of the crew's table: who brings them, where they stand, and how one is taken. They stand on
// the bare ground nearest the table, the reader's below it toward a right thumb and the other above it. With the rink's wall
// whole they stand at its two ends. The twin of iOS FloorMallets. Pure.

package crossy.floor

import kotlin.math.IEEErem
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

class FloorMallets internal constructor() {
    /** Whoever brought them, and stands behind the far one. */
    var bearer: String? = null
        internal set

    /** How much of them has come up out of the floor, and whether they are to be there. */
    internal var there = 1f
    internal var stays = true

    /** How far they have gone from beside the table to the ends of the rink. */
    internal var ready = 0f
    internal var isReady = false

    /** The animal on its way with them: so many seconds of it, where it set out from, and the seconds that takes. */
    internal class Coming(val from: V2, val far: Float) {
        var time = 0f
    }
    internal var coming: Coming? = null

    /** How far each has been put down. */
    internal var putNear = 1f
    internal var putFar = 1f

    /** Whoever brought them stands in place, and goes with that wherever the table takes it. */
    internal var isHome = false

    /** How much the reader's gives under a finger. */
    internal var lift = 0f
    internal var isPressed = false

    /** All of them is there, at once. */
    internal fun arrive() {
        coming = null
        putNear = 1f
        putFar = 1f
    }

    internal companion object {
        /** How fast an animal comes with them, in points a second, the seconds either part of its way takes at least and at
         *  most, and the seconds it takes to put one down. */
        const val FAST = 620f
        const val LEAST = 0.35f
        const val MOST = 1.3f
        const val PUTS = 0.2f

        /** As large on the screen as in play, near enough, and always so; and how far clear of everything they stand. */
        const val POINTS = 28f
        const val CLEAR = 5f
        const val GROUND = -FloorShapes.THICK
    }
}

/** The seconds an animal takes to go so far. */
private fun FloorWorld.secondsTo(far: Float): Float = clamp(far * camera.scale / FloorMallets.FAST, FloorMallets.LEAST, FloorMallets.MOST)

// Opened

/** The floor is seen with a way into air hockey, or none. [isOut] for somebody the mallets have come to before. */
fun FloorWorld.openHockey(isOn: Boolean, isOut: Boolean) {
    doors.isOn = isOn
    doors.isOut = isOut
    doors.isInvited = false
    fence = null
    if (isOn) placeMallets()
    val has = isOn && isOut
    if (has && mallets == null) mallets = FloorMallets()
    if (!has && hockey == null) forgetMallets()
}
private fun FloorWorld.forgetMallets() {
    bearing?.goesHome = false
    mallets = null
}
private val FloorWorld.bearing: FloorAnimal? get() = mallets?.bearer?.let(::one)

/** The one who breaks the ice, if this crew has earned it, and whoever is nearest the table if not. */
private fun FloorWorld.whoBrings(): FloorAnimal? {
    val rides = rider?.let { animals[it] }
    val here = animals.filter { !it.isLeaving && it !== rides && !it.isSliding }
    return here.firstOrNull { it.kind == "ice-breaker" } ?: here.minByOrNull { it.at.long }
}

/** The glass has been let go. A flick is all the asking there is. */
internal fun FloorWorld.flicked(speed: Float) {
    if (doors.handLeaves(speed) && mallets == null) doors.isInvited = true
}

// Where they stand

/** Among the puzzles a mallet is one more round thing, and nobody would see it. So each stands on the nearest bare ground
 *  to the table, the reader's below it toward a right thumb and the other above it on the left: clear of every puzzle, the
 *  chairs, the card and the bell. */
internal fun FloorWorld.placeMallets() {
    val animal = FloorWorld.width(whole.scale) * whole.scale * 0.6f
    malletNear = bareGround(1f, over = 0f)
    malletFar = bareGround(-1f, over = animal)
}

/** The nearest bare ground to the table for a mallet: to the right and toward the reader, or for [side] -1 the other way.
 *  [over] is room kept above it. */
private fun FloorWorld.bareGround(side: Float, over: Float): V2 {
    val half = FloorMallets.POINTS
    val clear = FloorMallets.CLEAR
    val size = frame.size
    val view = whole
    if (size.x <= 100) return V2.ZERO
    val table = view.see(V3.ZERO, frame).at
    val boxes = plan.slabs.map { slab ->
        val seen = view.see(V3(slab.middle.x, -slab.middle.y, 0f), frame)
        seen.at to slab.size / 2f * seen.scale
    }
    // With the table up as well, and as it is at rest.
    val seats = listOf(tableUp(view.scale), tableLarge(view.scale)).map { FloorFurniture(it, chairs) }
    val bell = bellSeen
    val dome = bell.middle - V2(0f, bell.radius * 0.5f)
    fun isClear(p: V2, of: FloorFurniture): Boolean {
        if (p.far(table) - half < of.radius * view.scale + clear) return false
        if (of.chairs.any { p.far(table + it.at * view.scale) - half < it.size * 0.5f * view.scale + clear }) return false
        if (p.far(dome) - half < bell.radius * 1.4f + 12) return false
        return boxes.none { (at, reach) ->
            val off = (p - at).absolute() - reach
            V2(max(off.x, 0f), max(off.y, 0f)).long < half + clear
        }
    }
    // Clear of the table when that is up as well, where there is ground for that.
    for (one in seats) {
        var least = Float.POSITIVE_INFINITY
        var best = V2.ZERO
        var y = 0f
        while (y < size.y) {
            var x = 0f
            while (x < size.x / 2) {
                val p = table + V2(x, y) * side
                val isInView = p.x > half + 8 && p.x < size.x - half - 8 && p.y > frame.top - 40 + half + over && p.y > half && p.y < size.y - frame.bottom + 14 - half
                val cost = V2(x, y).long + x * 0.15f
                if (isInView && cost < least && isClear(p, one)) {
                    least = cost
                    best = p
                }
                x += 6
            }
            y += 6
        }
        if (least.isFinite()) return view.onLevel(best, FloorMallets.GROUND, frame)
    }
    // No bare ground at all: at the foot of the floor, over whatever is there.
    val last = table + V2(1f, 1f) * (side * (seats.last().radius * view.scale * 1.1f + half))
    return view.onLevel(last, FloorMallets.GROUND, frame)
}
private fun FloorWorld.levelAt(p: V2): Float = if (slab(p) == null) FloorMallets.GROUND else 0f
internal fun FloorWorld.besideTable(side: HockeySide, scale: Float): MalletPose {
    val at = if (side == HockeySide.NEAR) malletNear else malletFar
    val size = FloorMallets.POINTS / whole.scale * max(0.001f, 1 - (playing?.picture ?: 0f) * 1.2f)
    return MalletPose(V3(at.x, -at.y, levelAt(at)), size)
}

/** At the ends of the wall that has shown itself, as large on the screen as in play. */
private fun FloorWorld.atItsEnd(side: HockeySide): MalletPose {
    val edge = edge
    val size = FloorHockey.MALLET * rinkView().scale / camera.scale
    val at = edge.middle + V2(0f, (edge.half.y - size - 12 / camera.scale) * if (side == HockeySide.NEAR) 1 else -1)
    return MalletPose(V3(at.x, -at.y, levelAt(at)), size)
}

/** Where the glass lies in front of the reader's. */
internal val FloorWorld.beforeMine: V2
    get() = atItsEnd(HockeySide.NEAR).let { V2(it.at.x, -it.at.y - it.size - crystalSize - 10 / camera.scale) }

/** Behind the far one, facing the reader; or on it, at the end of the rink. */
private fun FloorWorld.stands(far: MalletPose): V2 =
    V2(far.at.x, -far.at.y + mix(-(far.size + width * 0.05f), far.size * 0.22f, mallets?.ready ?: 0f))

/** A mallet as it is now, by the table, in an animal's care, at the end of a rink or in play. */
fun FloorWorld.malletPose(side: HockeySide): MalletPose? {
    if (hockey != null) return hockeyPose(side)
    val now = mallets ?: return null
    val isNear = side == HockeySide.NEAR
    val beside = besideTable(side, camera.scale)
    var at = beside.at
    var size = beside.size
    if (now.ready > 0) {
        val end = atItsEnd(side)
        val e = swept(now.ready)
        at += (end.at - at) * e
        size = mix(size, end.size, e)
    }
    val put = if (isNear) now.putNear else now.putFar
    val bearer = if (put < 1) bearing else null
    if (bearer != null) {
        // Pushed along before whoever brings it, who is seen over it, the reader's on top.
        val foot = footOf(animals.indexOf(bearer))
        val high = foot.z * 0.5f + if (isNear) FloorShapes.MALLET_KNOB * size * 0.7f else 0f
        val held = V3(foot.x, -foot.y - size - width * 0.05f, high)
        at = held + (at - held) * smooth(0f, 1f, put)
    }
    val down = (1 - smooth(0f, 1f, now.there)) * (FloorShapes.MALLET_KNOB * size + 0.05f)
    return MalletPose(V3(at.x, at.y, at.z - down + if (isNear) now.lift * size * 0.16f else 0f), size)
}

/** An animal is on the far one, which has no knob then. */
val FloorWorld.isFarStoodOn: Boolean
    get() {
        val now = hockey ?: return mallets.let { it != null && it.ready > 0.6f && it.bearer != null }
        return now.kind != null && (now.kept.far == null || now.viewed > 0.55f)
    }

/** How much of them there is, for what they keep from the light. */
val FloorWorld.malletsThere: Float
    get() = hockey?.let { if (it.kept.near == null) it.malleted else 1f } ?: mallets?.there ?: 0f
fun FloorWorld.carriesMallets(index: Int): Boolean = hockey == null && mallets?.coming != null && animals[index] === bearing

// Taken

/** Whether a finger at this point of the screen is on the reader's mallet. */
fun FloorWorld.takesMallet(p: V2): Boolean {
    val now = mallets ?: return false
    if (hockey != null || held != null || now.putNear < 1 || now.there < 1) return false
    val pose = malletPose(HockeySide.NEAR)!!
    val seen = camera.see(pose.at + V3(0f, 0f, pose.size * 0.2f), frame)
    return p.far(seen.at) < max(24f, pose.size * seen.scale + 5)
}
fun FloorWorld.pressMallet(isDown: Boolean) {
    mallets?.isPressed = isDown
}

/** It is taken, and the wall comes up, or stays up. [finger] is where one still is, that plays with it from now on. */
fun FloorWorld.takeMallet(finger: V2?, stopped: HockeyStopped? = null) {
    if (hockey != null) return
    val raised = fence
    doors.isOut = true
    playHockey(mallets?.bearer, stopped)
    if (raised != null) hockey!!.stand(raised, camera, frame)
    hockey!!.finger = finger
}

// Time

internal fun FloorWorld.stepMallets(dt: Float): Boolean {
    if (doors.isInvited && canCome) comeWithMallets()
    val now = mallets ?: return false
    var isBusy = comeAlong(now, dt)
    fun go(v: Float, to: Float, seconds: Float): Float {
        if (v == to) return v
        isBusy = true
        return if (isCalm) to else if (to > v) min(to, v + dt / seconds) else max(to, v - dt / seconds)
    }
    now.there = go(now.there, if (now.stays) 1f else 0f, 0.35f)
    now.ready = go(now.ready, if (now.isReady) 1f else 0f, 0.6f)
    now.lift = go(now.lift, if (now.isPressed) 1f else 0f, 0.09f)
    if (!now.stays && now.there == 0f) {
        forgetMallets()
        return true
    }
    keepHome(now)
    return isBusy
}

/** The glass has come to rest, nobody holds anything, and the table is there to be seen. */
private val FloorWorld.canCome: Boolean
    get() {
        if (crystal.hold != null || crystal.speed != V2.ZERO || crystal.goal != null || held != null || takes != null) return false
        if ((turning.isAway && !turning.isRocking) || raised.at >= 0.02f || playing != null) return false
        return HockeySide.entries.all { side ->
            val p = camera.see(besideTable(side, camera.scale).at, frame).at
            p.x > 20 && p.y > 40 && p.x < frame.size.x - 20 && p.y < frame.size.y - 40
        }
    }
private fun FloorWorld.comeWithMallets() {
    doors.isInvited = false
    val now = FloorMallets()
    mallets = now
    val bearer = whoBrings()
    if (bearer != null) {
        now.bearer = bearer.kind
        if (!isCalm) {
            now.putNear = 0f
            now.putFar = 0f
            now.coming = FloorMallets.Coming(bearer.at, secondsTo(bearer.at.far(firstStop)))
            bearer.isSliding = false
            bearer.goesHome = false
            bearer.speed = V2.ZERO
        }
    } else if (!isCalm) {
        now.there = 0f
    }
    if (now.coming == null) doors.isOut = true
}

/** Beside the reader's, where the animal is when it puts that down. */
private val FloorWorld.firstStop: V2
    get() = besideTable(HockeySide.NEAR, camera.scale).let { V2(it.at.x - it.size * 0.6f, -it.at.y - it.size - width * 0.05f) }

/** Whoever brings them hops to the reader's side, puts one down, goes round the table and stands behind the other. */
private fun FloorWorld.comeAlong(now: FloorMallets, dt: Float): Boolean {
    val coming = now.coming ?: return false
    val bearer = bearing
    if (bearer == null) {
        now.arrive()
        return true
    }
    coming.time += dt
    val puts = FloorMallets.PUTS
    val first = firstStop
    val last = stands(besideTable(HockeySide.FAR, camera.scale))
    // Round the table, and not over it.
    val a = atan2(first.y, first.x)
    val turns = (atan2(last.y, last.x) - a).IEEErem(TAU)
    val round = secondsTo(abs(turns) * (first.long + last.long) / 2)
    val isOnItsWay: Boolean
    if (coming.time < coming.far) {
        isOnItsWay = true
        bearer.at = coming.from + (first - coming.from) * smooth(0f, 1f, coming.time / coming.far)
    } else {
        now.putNear = min(1f, (coming.time - coming.far) / puts)
        val t = clamp((coming.time - coming.far - puts) / round, 0f, 1f)
        isOnItsWay = t > 0 && t < 1
        val e = smooth(0f, 1f, t)
        val angle = a + turns * e
        // It never goes out of view on the way.
        val seen = onScreen(V2(cos(angle), sin(angle)) * mix(first.long, last.long, e))
        bearer.at = onFloor(V2(clamp(seen.x, FloorMallets.POINTS + 10, frame.size.x - FloorMallets.POINTS - 10), seen.y))
        if (t >= 1) now.putFar = min(1f, (coming.time - coming.far - puts - round) / puts)
        if (now.putNear >= 1) doors.isOut = true
    }
    if (isOnItsWay && bearer.high <= 0.001f) bearer.highSpeed = sqrt(2 * 13 * width * 0.13f)
    if (now.putFar >= 1) {
        now.coming = null
        now.isHome = true
    }
    return true
}

/** It stands behind the far one, and comes back there on its own feet whenever it has been anywhere else. */
private fun FloorWorld.keepHome(now: FloorMallets) {
    if (now.coming != null) return
    if (bearing == null) {
        if (now.bearer != null) return
        now.bearer = (whoBrings() ?: return).kind
        now.isHome = true
    }
    val bearer = bearing?.takeIf { !it.isLeaving } ?: return
    val spot = stands(malletPose(HockeySide.FAR)!!)
    bearer.home = spot
    val isRiding = rider?.let { animals[it] } === bearer
    if (isRiding || bearer.isSliding) now.isHome = false
    if (now.isHome) {
        bearer.at = spot
        bearer.goesHome = false
    } else if (!isRiding && !bearer.isSliding) {
        bearer.goesHome = true
        if (bearer.at.far(spot) < 0.004f || isCalm) now.isHome = true
    }
}

/** How high the bearer stands on the far mallet at the end of a rink. */
internal fun FloorWorld.bearerStands(index: Int): Float? {
    val now = mallets ?: return null
    if (hockey != null || now.ready <= 0 || !now.isHome || animals[index] !== bearing) return null
    val far = malletPose(HockeySide.FAR)!!
    return mix(0f, max(0f, far.at.z + FloorShapes.MALLET_STAND * far.size), now.ready)
}

// The wall shows itself

/** Where the wall is to be: round what is seen of the floor from afar, clear of the card and the bell. */
internal val FloorWorld.edge: HockeyEdge
    get() {
        val thick = FloorHockey.WALL_THICK * rinkView().scale
        val left = 2 + thick
        val right = frame.size.x - 2 - thick
        val top = frame.top - 18 + thick
        val bottom = frame.size.y - frame.bottom + 2 - thick
        val farLeft = whole.floor(V2(left, top), frame)
        val farRight = whole.floor(V2(right, top), frame)
        val nearLeft = whole.floor(V2(left, bottom), frame)
        val nearRight = whole.floor(V2(right, bottom), frame)
        val low = V2(max(farLeft.x, nearLeft.x), farLeft.y)
        val high = V2(min(farRight.x, nearRight.x), nearLeft.y)
        val half = (high - low) / 2f
        return HockeyEdge((low + high) / 2f, half, (HockeyRink.CORNER / rink.halfWidth).toFloat() * half.x)
    }

/** The glass goes on by a flick, and the wall is there for it. */
internal val FloorWorld.meetsWall: Boolean get() = doors.isFlicked
private fun FloorWorld.fenceUp(): HockeyFence = fence ?: edge.let { HockeyFence(it.middle, it.half, rink) }.also { fence = it }

/** It has met the edge here. */
internal fun FloorWorld.meetFence(p: V2, force: Float) {
    val now = fenceUp()
    now.raise(p)
    val side = p.x - now.middle.x
    told += FloorTold.Rink(force, if (abs(side) > now.half.x * 0.8f) (if (side < 0) -1 else 1) else 0)
    if (!now.isWhole || now.isAnswered) return
    // It is whole: the mallets are at its ends, and the glass goes to lie before the reader's.
    now.isAnswered = true
    doors.isInvited = false
    val known = mallets
    val both = known ?: FloorMallets().also {
        it.there = 0f
        it.ready = 1f
        it.bearer = whoBrings()?.kind
        mallets = it
    }
    if (known?.coming != null) {
        known.arrive()
        doors.isOut = true
    }
    both.isReady = true
    both.stays = true
    crystal.goal = beforeMine
}
internal fun FloorWorld.stepFence(dt: Float): Boolean {
    if (meetsWall && crystal.hold == null && crystal.goal == null && crystal.speed != V2.ZERO) {
        // A moment before the glass is there the wall is.
        val edge = edge
        val way = edge.outside(crystal.at, crystalSize)
        val into = crystal.speed.dot(way)
        if (into * camera.scale > 60 && edge.far < 0 && -edge.far / into < 0.17f) fenceUp().expect(crystal.at + crystal.speed * (-edge.far / into))
    }
    val now = fence ?: return false
    val isBusy = now.step(dt)
    if (now.isDown) {
        fence = null
        return true
    }
    if (now.isSinking) return isBusy
    if (crystal.hold != null || crystal.speed != V2.ZERO || crystal.goal != null || held != null || takes != null) {
        now.restsSince = null
        return isBusy
    }
    if (now.isAnswered && crystal.at.far(beforeMine) > 0.02f) {
        // Flicked again it comes back to its place, and brought to a puzzle it is the reading glass.
        if (doors.isFlicked && !crystal.isOnTable) crystal.goal = beforeMine else sinkFence(now)
        return true
    }
    val since = now.restsSince ?: doors.clock.also { now.restsSince = it }
    if (doors.clock - since <= now.holds) return isBusy
    sinkFence(now)
    return true
}
private fun FloorWorld.sinkFence(now: HockeyFence) {
    now.sink()
    if (!now.isAnswered) return
    mallets?.isReady = false
    mallets?.stays = doors.isOut
    if (crystal.isOnTable || crystal.at.far(beforeMine) >= 0.05f) return
    crystal.goal = plan.slabs[plan.closest(crystal.at) ?: return].middle
}

/** When something is to move again though nothing does now, by the clock that is kept for it. */
val FloorWorld.wakesAt: Double?
    get() {
        val now = fence?.takeIf { !it.isSinking } ?: return null
        return now.restsSince?.let { it + now.holds + 0.001 }
    }
