// The crew's table as something to use. It comes up large when it is touched, so that its rim can be turned and the
// floor goes back in time, and has a bell that stands while there is sound and lies on its side while there is none.
// Set back on it, the crystal has the whole floor play. Pure.

package crossy.floor

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

class FloorBell internal constructor() {
    var isUp = false
        internal set

    /** 1 while it stands, and 0 lying down. */
    internal val standing = Spring()
    val stands: Float get() = standing.at
    internal val swinging = Spring()

    internal companion object {
        /** Its height, and how far out on the table it stands, in the table's radii. */
        const val HIGH = 0.42f
        const val OUT = 0.83f
    }
}

/** The slab at a point, if it is there at the time the table is turned to. */
fun FloorWorld.slab(p: V2): Int? = plan.slab(p)?.takeIf { here[it] > 0.5f }

// Up, and turned

fun FloorWorld.raiseTable(up: Boolean) {
    isRaised = up
}

/** A finger on the rim, at this point of the screen. */
fun FloorWorld.takeTable(p: V2) {
    touch()
    turning.take(angle(p))
}
fun FloorWorld.turnTable(p: V2) = turning.drag(angle(p))

/** Let go, the finger going at so many points a second. */
fun FloorWorld.letGoTable(p: V2, speed: V2) {
    val way = p - tableSeen.middle
    turning.letGo((way.x * speed.y - way.y * speed.x) / max(200f, way.dot(way)))
}

/** Back to when so many puzzles were solved, and kept there. */
fun FloorWorld.turnBack(shown: Int) {
    touch()
    turning.hold(shown)
}

/** It comes forward to today by itself. */
fun FloorWorld.turnForward() = turning.letGo(0f)

private fun FloorWorld.angle(p: V2): Float {
    val way = p - tableSeen.middle
    return atan2(way.y, way.x)
}

/** The middle of the table's top on the screen, and its radius there. */
val FloorWorld.tableSeen: FloorHandAt
    get() {
        val table = table
        val seen = camera.see(V3(0f, 0f, table.top), frame)
        return FloorHandAt(seen.at, table.radius * seen.scale)
    }

enum class TablePart { RIM, BELL }

/** What of the table is at a point of the screen. The crystal in its seat is the crystal's. */
fun FloorWorld.tableAt(p: V2): TablePart? {
    val seen = tableSeen
    if (seen.radius > 38) {
        val pose = bellPose
        val at = camera.see(pose.at + pose.turn.act(V3(0f, 0f, pose.size / 2)), frame)
        if (p.far(at.at) < max(20f, pose.size * at.scale * 0.8f)) return TablePart.BELL
    }
    return if (p.far(seen.middle) < max(24f, seen.radius * 1.15f)) TablePart.RIM else null
}

internal fun FloorWorld.stepTurning(dt: Float): Boolean {
    val was = shown
    var isBusy = turning.step(dt, isCalm)
    if (shown != was) told += FloorTold.Night
    val now = turning.shown
    if (turning.isAway || isBusy || here.any { it < 1 }) {
        for (i in here.indices) here[i] = clamp((now - i - 0.25f) / 0.5f, 0f, 1f)
        comeIn(now)
    }
    val to = if (isRaised || turning.isAway) 1f else 0f
    raised.step(to, 2.6f, if (isCalm) 1f else 0.7f, dt)
    if (abs(raised.speed) > 0.004f || abs(raised.at - to) > 0.002f) isBusy = true else raised.rest(to)
    return ring(dt) || isBusy
}

/** The whole floor is as large as it was then, and the view comes in on it. */
private fun FloorWorld.comeIn(shown: Float) {
    val low = plan.edgesAt[floor(shown).toInt()]
    val high = plan.edgesAt[min(plan.edgesAt.size - 1, ceil(shown).toInt())]
    val t = shown - floor(shown)
    fit(FloorBox(mix(low.left, high.left, t), mix(low.top, high.top, t), mix(low.right, high.right, t), mix(low.bottom, high.bottom, t)))
}

// The bell

/** There is sound now, or there is none. */
fun FloorWorld.setSound(on: Boolean) {
    bell.isUp = on
    if (on && !isCalm) bell.swinging.speed = 12f
}
private fun FloorWorld.ring(dt: Float): Boolean {
    val standing = bell.standing
    val to = if (bell.isUp) 1f else 0f
    standing.step(to, if (bell.isUp) 3.2f else 2.2f, if (isCalm) 1f else 0.6f, dt)
    if (standing.at < 0) {
        standing.at = 0f
        standing.speed *= if (isCalm) 0f else -0.3f
    }
    val falls = abs(standing.speed) > 0.01f || abs(standing.at - to) > 0.004f
    if (!falls) standing.rest(to)
    val w = TAU * 2.9f
    val swinging = bell.swinging
    swinging.speed += (-w * w * swinging.at - 4.4f * swinging.speed) * dt
    swinging.at += swinging.speed * dt
    val rings = abs(swinging.at) + abs(swinging.speed) * 0.05f > 0.004f
    if (!rings) swinging.rest(0f)
    return falls || rings
}

/** Where the bell stands. It goes over its lip, and lies on that and its shoulder. */
val FloorWorld.bellPose: FloorPose
    get() {
        val table = table
        val size = table.radius * FloorBell.HIGH
        val around = 0.75f - turning.turn
        val tip = (1 - clamp(bell.stands, 0f, 1.06f)) * 1.83f + bell.swinging.at * 0.5f
        val facing = Quat.round(around + PI.toFloat() / 2, Z)
        val turn = facing * Quat.round(tip, Y)
        val lip = V3((if (tip >= 0) 0.5f else -0.5f) * size, 0f, 0f)
        val foot = Quat.round(around, Z).act(V3(table.radius * FloorBell.OUT, 0f, table.top))
        return FloorPose(foot + facing.act(lip) - turn.act(lip), turn, size)
    }

// The floor plays

internal fun FloorWorld.stepPlaying(dt: Float): Boolean {
    val to = if (playing == null) 1f else 0f
    val isBusy = figures != to
    if (isBusy) figures = if (abs(figures - to) < 0.01f) to else ease(figures, to, 9f, dt)
    val now = playing ?: return isBusy
    val begun = now.begun
    val goesOn = now.step(dt)
    if (now.begun > begun) told += FloorTold.Plays
    if (!goesOn) playing = null
    return true
}

/** Where the picture that all of them make is on the screen, and how large. */
val FloorWorld.pictured: FloorCamera.Seen
    get() {
        val e = plan.edges
        val seen = camera.see(V3((e.left + e.right) / 2, -(e.top + e.bottom) / 2, 0f), frame)
        return FloorCamera.Seen(seen.at, min(e.right - e.left, e.bottom - e.top) * seen.scale * 1.42f)
    }
