// The crew's table as something to use. It comes up large when it is touched, so that its rim can be turned and the
// floor goes back in time. Only its own angle answers the finger: the view is still, and a puzzle that goes or comes
// does that by itself. Set back on the table, the crystal has the whole floor play. The twin of iOS FloorTabletop. Pure.

package crossy.floor

import kotlin.math.IEEErem
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.max
import kotlin.math.min

/** The slab at a point, if it is there at the time the table is turned to. */
fun FloorWorld.slab(p: V2): Int? = plan.slab(p)?.takeIf { here[it] > 0.5f }

// Up, and turned

fun FloorWorld.raiseTable(up: Boolean) {
    isRaised = up
}

/** A finger on the rim, at this point of the screen. Close up, all of the floor is shown first. */
fun FloorWorld.takeTable(p: V2) {
    touch()
    showAll()
    turning.take(angle(p))
}
fun FloorWorld.turnTable(p: V2) {
    if (hockey != null) return
    // Until the floor is all in view, and across the middle of the table, the finger goes and nothing else.
    if (!turns(p)) return turning.follow(angle(p))
    val was = turning.turn
    turning.drag(angle(p), slack = STRING / p.far(stands.middle))
    if (turning.turn != was) rings.handMoves()
}

/** Let go, the finger going at so many points a second. */
fun FloorWorld.letGoTable(p: V2, speed: V2) {
    if (!turns(p)) return turning.letGo(0f)
    turning.letGo((angle(p + speed * SOON) - angle(p)).IEEErem(TAU) / SOON)
}
private fun FloorWorld.turns(p: V2): Boolean = stands.let { !isNear && p.far(it.middle) > it.radius * 0.35f }

/** Points a finger may stray before it pulls, and the seconds its speed is taken over. */
private const val STRING = 0.6f
private const val SOON = 0.004f

/** Back to when so many puzzles were solved, and kept there. */
fun FloorWorld.turnBack(shown: Int) {
    touch()
    showAll()
    turning.hold(shown)
}

/** How far it is turned from today, in radians. The rim's hint is no turning. */
val FloorWorld.turnedBack: Float get() = if (turning.isRocking) 0f else abs(turning.turn)

/** It comes forward to today by itself. */
fun FloorWorld.turnForward() = turning.letGo(0f)

/** How far round a point of the screen is, on the top of the table as it will stand: it may still be coming up, and an
 *  angle taken from a middle that moves would turn it. */
private fun FloorWorld.angle(p: V2): Float {
    val on = whole.onLevel(p, tableUp(whole.scale) * FloorShapes.TABLE_TOP, frame)
    return atan2(on.y, on.x)
}
private val FloorWorld.stands: FloorHandAt
    get() {
        val up = tableUp(whole.scale)
        val seen = whole.see(V3(0f, 0f, up * FloorShapes.TABLE_TOP), frame)
        return FloorHandAt(seen.at, up * seen.scale)
    }

/** The middle of the table's top on the screen, and its radius there. */
val FloorWorld.tableSeen: FloorHandAt
    get() {
        val table = table
        val seen = camera.see(V3(0f, 0f, table.top), frame)
        return FloorHandAt(seen.at, table.radius * seen.scale)
    }

/** Whether a point of the screen is on the table's rim. The crystal in its seat is the crystal's. */
fun FloorWorld.isRim(p: V2): Boolean = tableSeen.let { p.far(it.middle) < max(24f, it.radius * 1.15f) }

// How a puzzle lies while it goes or comes. It sinks away and fades, and never rises: the table and its chairs stand
// over the puzzles round them, and one that rose would come up through a seat. With less motion it only fades.

/** How far down a puzzle that has gone is, and how much smaller, and the seconds it takes to go and to come. */
private const val SINKS = 0.3f
private const val SHRINKS = 0.1f
private const val GOES = 0.24f
private const val COMES = 0.26f

private fun FloorWorld.gone(slab: Int): Float = if (isCalm) 0f else 1 - here[slab]

/** How high it is, with what the crystal does to it. */
fun FloorWorld.highOf(slab: Int): Float = rocking[slab].sink - SINKS * gone(slab)

/** How large it is, of its own size. */
fun FloorWorld.largeOf(slab: Int): Float = 1 - SHRINKS * gone(slab)

internal fun FloorWorld.stepTurning(dt: Float): Boolean {
    var isBusy = turning.step(dt, isCalm)
    val passed = turning.takePassed()
    // One for each puzzle that has gone or come.
    repeat(passed) { told += FloorTold.Night }
    if (passed > 0) {
        isLaying = true
        isStirred = true
    }
    isBusy = layDown(dt) || isBusy
    // Who stands where is asked again once the table has been still for a moment, and not before: nobody walks about
    // while it turns. A finger turns it between two steps, so this goes by where it was at the last one.
    stillFor = if (turning.turn != turnedTo || passed > 0 || !turning.isSettled) 0f else stillFor + dt
    turnedTo = turning.turn
    if (isStirred) {
        isBusy = true
        if (stillFor > STILL) {
            isStirred = false
            told += FloorTold.Stands
        }
    }
    val to = if (isRaised || (turning.isAway && !turning.isRocking)) 1f else 0f
    raised.step(to, 2.6f, if (isCalm) 1f else 0.7f, dt)
    if (abs(raised.speed) > 0.004f || abs(raised.at - to) > 0.002f) isBusy = true else raised.rest(to)
    return isBusy
}

/** Seconds the table is still for. */
private const val STILL = 0.45f

/** Each puzzle that has gone sinks away, and each that has come rises to its place, by itself. */
private fun FloorWorld.layDown(dt: Float): Boolean {
    if (!isLaying) return false
    isLaying = false
    for (i in here.indices) {
        val isThere = i < shown
        if (laying[i] == if (isThere) 1f else 0f) continue
        laying[i] = if (isThere) min(1f, laying[i] + dt / COMES) else max(0f, laying[i] - dt / GOES)
        here[i] = smooth(0f, 1f, laying[i])
        isLaying = true
    }
    return isLaying
}

// The floor plays

/** How a puzzle stands while the floor plays. All of them are flat before a table that comes up is over them. */
fun FloorWorld.plays(slab: Int): FloorPerformance.Slab? = playing?.slab(slab, covered = raised.at)

internal fun FloorWorld.stepPlaying(dt: Float): Boolean {
    val to = if (playing == null) 1f else 0f
    val isBusy = figures != to
    if (isBusy) figures = if (abs(figures - to) < 0.01f) to else ease(figures, to, 9f, dt)
    val now = playing ?: return isBusy
    // Not before the table is down again: the puzzles beside it are the first to turn over.
    if (!now.hasStarted && !now.isStopped && raised.at > 0.02f) return true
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
