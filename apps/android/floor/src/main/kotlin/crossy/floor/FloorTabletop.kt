// The crew's table as something to use. It comes up large when it is touched, so that its rim can be turned and the
// floor goes back in time. The one thing on the screen that answers a turning finger at once is the table's own angle:
// the view is still, and the puzzles go and come by themselves. Beside it is a desk bell, which is pressed for sound.
// Set back on the table, the crystal has the whole floor play. Pure.

package crossy.floor

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.max
import kotlin.math.min

class FloorBell internal constructor() {
    /** There is sound. */
    var isOn = false
        internal set

    /** Where its foot stands on the floor, and the foot's radius there. */
    internal var at = V2.ZERO
    internal var size = 0.2f

    /** How far down its button is, 0 to 1. */
    internal val pressing = Spring()
    val down: Float get() = pressing.at
    internal var isPressed = false

    /** It shivers when it rings. */
    internal val swinging = Spring()

    internal companion object {
        /** Its foot's radius on the screen with all of the floor in view, in points: 64 across, for a finger. */
        const val POINTS = 32f

        /** How far it keeps from anything else, and the points it is given at the foot of a floor that leaves no corner. */
        const val CLEAR = 8f
        const val ROOM = 2 * POINTS + 2 * CLEAR
    }
}

/** The slab at a point, if it is there at the time the table is turned to. */
fun FloorWorld.slab(p: V2): Int? = plan.slab(p)?.takeIf { here[it] > 0.5f }

// Up, and turned

fun FloorWorld.raiseTable(up: Boolean) {
    isRaised = up
}

/** A finger on the rim, at this point of the screen. Close up, all of the floor is seen first. */
fun FloorWorld.takeTable(p: V2) {
    touch()
    if (isNear) {
        rimWaits = p
        showAll()
    } else {
        turning.take(angle(p))
    }
}
fun FloorWorld.turnTable(p: V2) {
    if (rimWaits != null) rimWaits = p else turning.drag(angle(p))
    tellPassed()
}

/** Let go, the finger going at so many points a second. */
fun FloorWorld.letGoTable(p: V2, speed: V2) {
    rimWaits = null
    val way = p - tableSeen.middle
    turning.letGo((way.x * speed.y - way.y * speed.x) / max(200f, way.dot(way)))
}

/** Back to when so many puzzles were solved, and kept there. */
fun FloorWorld.turnBack(shown: Int) {
    touch()
    showAll()
    turning.hold(shown)
}

/** It comes forward to today by itself. */
fun FloorWorld.turnForward() {
    rimWaits = null
    turning.letGo(0f)
}

/** Round the table as it is when it is all the way up, and on the table itself and not on the glass, so that what is
 *  under the finger stays under it. The table is higher then, and so a little further up the screen, and an angle taken
 *  from a middle that moves would turn it. */
private fun FloorWorld.angle(p: V2): Float {
    val at = camera.onLevel(p, tableUp * FloorShapes.TABLE_TOP, frame)
    return atan2(at.y, at.x)
}

/** One for each puzzle that has gone or come. */
private fun FloorWorld.tellPassed() = repeat(turning.takePassed()) { told += FloorTold.Night }

/** The middle of the table's top on the screen, and its radius there. */
val FloorWorld.tableSeen: FloorHandAt
    get() {
        val table = table
        val seen = camera.see(V3(0f, 0f, table.top), frame)
        return FloorHandAt(seen.at, table.radius * seen.scale)
    }

enum class TablePart { RIM, BELL }

/** What of the table is at a point of the screen, or its bell. The crystal in its seat is the crystal's. */
fun FloorWorld.tableAt(p: V2): TablePart? {
    if (p.far(bellSeen.middle) < max(28f, bellSeen.radius)) return TablePart.BELL
    val seen = tableSeen
    return if (p.far(seen.middle) < max(24f, seen.radius * 1.15f)) TablePart.RIM else null
}

internal fun FloorWorld.stepTurning(dt: Float): Boolean {
    rimWaits?.let {
        if (!isNear) {
            rimWaits = null
            turning.take(angle(it))
        }
    }
    var isBusy = turning.step(dt, isCalm)
    tellPassed()
    val shown = shown
    for (i in here.indices) {
        val to = if (i < shown) 1f else 0f
        if (here[i] == to) continue
        isBusy = true
        here[i] = clamp(here[i] + (if (to > 0) dt else -dt) / COMES, 0f, 1f)
    }
    isBusy = waitToStand(dt) || isBusy
    val to = if (isRaised || turning.isAway) 1f else 0f
    // Up without a swing, so that it is still from the moment it is up.
    raised.step(to, 2.6f, if (isCalm) 1f else if (to > 0) 0.95f else 0.8f, dt)
    if (abs(raised.speed) > 0.004f || abs(raised.at - to) > 0.0005f) isBusy = true else raised.rest(to)
    return stepBell(dt) || isBusy
}

/** Who stands where is asked again once the table has been still for a moment, and not before: nobody walks about while
 *  it turns. */
private fun FloorWorld.waitToStand(dt: Float): Boolean {
    if (abs(turning.turn - turnedTo) > 0.05f) {
        turnedTo = turning.turn
        stillFor = 0f
    }
    if (shown == stoodAt) return false
    stillFor += dt
    if (stillFor < STILL) return true
    stoodAt = shown
    told += FloorTold.Stands
    return false
}

/** Seconds a puzzle takes to go or to come, how far up it goes, and how long the table is still for. */
private const val COMES = 0.26f
private const val LIFTS = 1.4f
private const val STILL = 0.45f

/** How much of a slab is there, for the eye: it goes quicker and quicker, and comes slower and slower. */
fun FloorWorld.thereOf(slab: Int): Float = smooth(0f, 1f, here[slab])

/** How far up a slab is that is going or coming. With less motion it only fades. */
fun FloorWorld.liftOf(slab: Int): Float = if (isCalm) 0f else (1 - thereOf(slab)) * LIFTS

// The bell

/** A finger is on its button, or lets that up. */
fun FloorWorld.pressBell(down: Boolean) {
    if (down) {
        touch()
        if (!bell.isPressed) told += FloorTold.Button
    }
    bell.isPressed = down
}

/** There is sound now, or there is none. */
fun FloorWorld.setSound(on: Boolean) {
    bell.isOn = on
    if (on && !isCalm) bell.swinging.speed = 9f
}
private fun FloorWorld.stepBell(dt: Float): Boolean {
    val pressing = bell.pressing
    val to = if (bell.isPressed) 1f else 0f
    pressing.step(to, if (bell.isPressed) 7f else 4.5f, if (isCalm) 1f else if (bell.isPressed) 1f else 0.6f, dt)
    val presses = abs(pressing.speed) > 0.01f || abs(pressing.at - to) > 0.004f
    if (!presses) pressing.rest(to)
    val w = TAU * 6.5f
    val swinging = bell.swinging
    swinging.speed += (-w * w * swinging.at - 9f * swinging.speed) * dt
    swinging.at += swinging.speed * dt
    val rings = abs(swinging.at) + abs(swinging.speed) * 0.025f > 0.002f
    if (!rings) swinging.rest(0f)
    return presses || rings
}

/** Where the bell stands, always upright but for its shiver, and with its front to the reader. While a puzzle is in the
 *  hand it is gone: the card has the place of it then, and more to say. */
val FloorWorld.bellPose: FloorPose
    get() = FloorPose(
        V3(bell.at.x, -bell.at.y, -FloorShapes.THICK), if (bell.swinging.at == 0f) Quat.NONE else Quat.round(bell.swinging.at * 0.3f, Y),
        bell.size * max(0.001f, 1 - smooth(0f, 0.6f, lifted)),
    )

/** The bell's middle on the screen, and its foot's radius there. */
val FloorWorld.bellSeen: FloorHandAt
    get() {
        val seen = camera.see(V3(bell.at.x, -bell.at.y, 0f), frame)
        return FloorHandAt(seen.at, bell.size * seen.scale)
    }

/** The corner over the card on one side or the other, near a thumb. */
internal fun FloorWorld.bellCorner(isLeft: Boolean): V2 {
    val off = FloorBell.POINTS + FloorBell.CLEAR
    return V2(if (isLeft) frame.left + off else frame.size.x - frame.right - off, frame.size.y - frame.bottom - off)
}

/** The first corner, the right one before the left, where it stands over no puzzle and clear of the table when that is
 *  up. Null when a puzzle is in both. */
internal fun FloorWorld.bellPlace(view: FloorCamera): V2? {
    val clear = FloorBell.POINTS + FloorBell.CLEAR
    for (isLeft in booleanArrayOf(false, true)) {
        val p = bellCorner(isLeft)
        val table = view.see(V3.ZERO, frame).at
        if (p.far(table) < tableUpPoints * 1.5f + clear) continue
        val isFree = plan.slabs.all { slab ->
            val low = view.see(V3(slab.middle.x - slab.size.x / 2, -(slab.middle.y - slab.size.y / 2), 0f), frame).at
            val high = view.see(V3(slab.middle.x + slab.size.x / 2, -(slab.middle.y + slab.size.y / 2), 0f), frame).at
            V2(clamp(p.x, low.x, high.x), clamp(p.y, low.y, high.y)).far(p) > clear
        }
        if (isFree) return view.floor(p, frame)
    }
    return null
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
