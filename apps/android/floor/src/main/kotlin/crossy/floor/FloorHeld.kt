// A puzzle taken up into the crystal. The slab leaves its place and the glass comes up to the reader with it. It is
// turned under a finger: one way over, to its back, and the other way takes its squares off again in the order they
// were placed. Pressed and kept pressed it gives, and that is the way into its room. Pure.

package crossy.floor

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** How far past its back a finger turns a puzzle, and how far it tips it either way, in radians. How far that is belongs
 *  to what is on the back, whose sheen is there to be played with, so whoever draws that says. */
class FloorTurns(val past: Float = 0f, val tips: Float = 0f)

class FloorHeld internal constructor(val slab: Int) {
    /** How far up it is: 0 in its place, 1 in the hand. */
    internal val rise = Spring()
    val up: Float get() = rise.at

    /** It is on its way home. */
    var isReleased = false
        internal set

    /** How far it is turned to the right, and tipped toward the reader. */
    internal val turning = Spring()
    val turn: Float get() = turning.at
    internal var turnsTo = 0f
    internal val tipping = Spring()
    val tipped: Float get() = tipping.at

    /** Seconds into its swing past flat, which shows each time it comes up that it has another side; how it was turned when
     *  that began, and whether it is on its way back from it. */
    private var arriving: Float? = null
    private var arrivedFrom = 0f
    private var isSwinging = false

    internal fun swing() {
        if (isReleased) return
        arriving = 0f
        arrivedFrom = turn
        isSwinging = false
    }
    internal fun stopSwinging() {
        arriving = null
        isSwinging = false
    }

    /** On its way to the hand. False once it is flat, or past that and on its way back. */
    internal fun arrives(dt: Float): Boolean {
        val time = arriving ?: return false
        val along = min(1f, (time + dt) / SWINGS_FOR)
        val was = turn
        turning.at = mix(arrivedFrom, SWINGS, swept(along))
        turning.speed = if (along < 1) (turn - was) / dt else 0f
        arriving = if (along < 1) time + dt else null
        isSwinging = along >= 1
        return true
    }

    /** How quickly it comes to where it is to be. */
    internal val comesHz: Float get() = if (isSwinging) SWINGS_HOME_HZ else 1.5f

    /** How it was turned when a finger came down on it. */
    internal var from: V2? = null

    /** How far it has given under a press, 0 to 1. */
    internal val giving = Spring()
    val effort: Float get() = giving.at
    internal var isPressed = false

    /** How far two fingers have it given. */
    internal var pinched: Float? = null
    internal var isStuck = false

    /** How far through it the reader has gone, into the room. */
    var through = 0f
        internal set
    internal var isGoing = false
    internal var hasOpened = false

    /** How much of the puzzle is filled in, and how far its colours have run together since. */
    var along = 1f
        internal set
    internal var alongTo = 1f
    var settled = 1f
        internal set

    /** Somebody has its squares coming off or going on. */
    var isBeingPlayed = false
        internal set

    /** Its back is to the reader. */
    val isOver: Boolean get() = cos(turn) < 0

    internal companion object {
        const val HALF = PI.toFloat()

        /** How far it is turned for all of a puzzle's squares to be off, and past where it goes over. */
        const val TAKES = 1.05f
        const val OVER = 0.8f

        /** How far past flat it swings, sixteen degrees, after how many seconds, and how quickly it comes back. */
        const val SWINGS = 16 * TAU / 360
        const val SWINGS_FOR = 0.24f
        const val SWINGS_HOME_HZ = 1.8f

        /** Seconds of pressing until it gives, and how far one that does not give goes. */
        const val GIVES = 0.8f
        const val CLOSED = 0.4f
    }
}

data class FloorHandAt(val middle: V2, val radius: Float)

/** Where the crystal is in the hand, in points of the screen, and its radius there. */
val FloorWorld.hand: FloorHandAt
    get() {
        val high = frame.size.y - frame.top - frame.bottom
        val radius = min(min(frame.size.x * 0.46f, high * 0.36f), 320f)
        return FloorHandAt(V2(frame.size.x / 2, frame.top + high * 0.42f), radius * swell)
    }
private val FloorWorld.swell: Float
    get() {
        val held = held ?: return 1f
        if (held.through <= 0) return 1 + 0.16f * (1 - exp(-1.7f * held.effort)) / (1 - exp(-1.7f))
        return (if (held.isGoing) 1.16f else 1f) * (1 + 2.6f * held.through * held.through)
    }

/** How far up in the hand it is, never past. */
val FloorWorld.lifted: Float get() = clamp(held?.up ?: 0f, 0f, 1f)

// Up and home

/** Whether this puzzle is in the hand, or on its way there. */
fun FloorWorld.isUp(slab: Int): Boolean = takes == slab || held?.let { it.slab == slab && !it.isReleased } == true

/** The crystal goes to a puzzle and takes it up. */
fun FloorWorld.takeUp(slab: Int) {
    if (slab !in plan.slabs.indices || isUp(slab)) return
    held?.let {
        if (it.slab == slab) {
            it.isReleased = false
            it.swing()
            return
        }
    }
    land(isQuiet = true)
    send(slab)
    takes = slab
}
fun FloorWorld.putBack() {
    takes = null
    val held = held ?: return
    held.isReleased = true
    held.stopSwinging()
    held.turnsTo = 0f
    held.giving.rest(0f)
    held.isPressed = false
    held.from = null
    held.pinched = null
    held.isBeingPlayed = false
    held.alongTo = 1f
}
fun FloorWorld.turnOver() {
    val held = held?.takeIf { !it.isReleased } ?: return
    held.stopSwinging()
    held.turnsTo = if (held.turnsTo > 1) 0f else FloorHeld.HALF
    told += FloorTold.Turns
}

/** Into its room, as a press that was kept up would. */
fun FloorWorld.goThrough() {
    val held = held?.takeIf { opens(it.slab) && !it.isGoing } ?: return
    held.isGoing = true
    held.isPressed = false
    held.from = null
    held.turnsTo = 0f
    told += FloorTold.Gives
}

/** The reader is back from the room. */
fun FloorWorld.comeBack() {
    val held = held ?: return
    held.isGoing = false
    held.hasOpened = false
    held.giving.rest(0f)
}

/** The puzzle whose room is to be opened, once. */
fun FloorWorld.takeOpened(): Int? {
    val held = held?.takeIf { it.isGoing && it.through > 0.7f && !it.hasOpened } ?: return null
    held.hasOpened = true
    return held.slab
}
private fun FloorWorld.opens(slab: Int): Boolean = canOpen.getOrNull(slab) == true

// Under a finger

/** A finger comes down while a puzzle is up. Whether it is on the crystal. */
fun FloorWorld.pressHand(p: V2): Boolean {
    val held = held?.takeIf { !it.isReleased && !it.isGoing } ?: return false
    val hand = hand
    val isOn = p.far(hand.middle) < hand.radius * 1.06f
    held.from = if (isOn) V2(held.turn, held.tipping.at) else null
    if (isOn) held.stopSwinging()
    // Its back has only words on it, and does not give.
    held.isPressed = isOn && !held.isOver
    return isOn
}

/** The finger has gone so far from where it came down. */
fun FloorWorld.turnHand(far: V2) {
    val held = held ?: return
    val from = held.from ?: return
    val radius = hand.radius
    held.isPressed = false
    // Its skin goes with the finger.
    held.turning.rest(clamp(from.x + far.x / (radius * 0.92f), -FloorHeld.TAKES - 0.12f, FloorHeld.HALF + turns.past))
    held.tipping.rest(clamp(from.y + far.y / (radius * 1.5f), -turns.tips, turns.tips))
    held.isBeingPlayed = held.turn < -0.04f
    held.alongTo = if (held.isBeingPlayed) clamp(1 + (held.turn + 0.04f) / (FloorHeld.TAKES - 0.04f), 0f, 1f) else 1f
}

/** Two fingers come apart on it, by this many times: further is into its room, and together is home. */
fun FloorWorld.pinchHand(times: Float) {
    val held = held?.takeIf { !it.isGoing && !it.isReleased } ?: return
    if (times < 0.8f) return putBack()
    held.from = null
    held.isPressed = false
    held.pinched = clamp(ln(times) / ln(1.7f), 0f, 1f)
}
fun FloorWorld.letGoPinch() {
    held?.pinched = null
}

/** So much of the puzzle filled in, for somebody who sets it and does not turn it. Null lets the rest come. */
fun FloorWorld.play(share: Float?) {
    val held = held?.takeIf { !it.isReleased } ?: return
    held.isBeingPlayed = share != null
    held.alongTo = clamp(share ?: 1f, 0f, 1f)
}

/** The finger is up, having gone at so many points a second. */
fun FloorWorld.letGoHand(speed: V2, wasTap: Boolean) {
    val held = held?.takeIf { !it.isGoing && !it.isReleased } ?: return
    held.isPressed = false
    val wasOn = held.from != null
    held.from = null
    if (wasTap) {
        if (!wasOn) return putBack()
        if (held.turnsTo > 1) return turnOver()
        // It gives a little, to say that there is more.
        held.giving.speed += 8
        held.giving.at = max(held.effort, 0.03f)
        return
    }
    if (!wasOn) return
    val on = held.turn + speed.x / hand.radius * 0.16f
    val was = held.turnsTo
    held.turnsTo = if (held.turn > 0 && on > FloorHeld.OVER + (if (was > 1) 1.2f else 0f)) FloorHeld.HALF else 0f
    if (held.turnsTo != was) told += FloorTold.Turns
    held.isBeingPlayed = false
    held.alongTo = 1f
}

// Time

internal fun FloorWorld.stepHeld(dt: Float): Boolean {
    takes?.let { if (crystal.at.far(plan.slabs[it].middle) < if (isCalm) 0.02f else 0.3f) lift(it) }
    val held = held ?: return false
    val isPressed = push(held, dt)
    var isBusy = go(held, dt)
    isBusy = swing(held, dt) || isBusy
    isBusy = play(held, dt) || isBusy
    return rise(held, dt) || isBusy || isPressed
}

private fun FloorWorld.lift(slab: Int) {
    takes = null
    held = FloorHeld(slab).also { it.swing() }
    told += FloorTold.Lifts
    if (rider != null) leaveRider(V2.ZERO, goesHome = true)
    // Whoever stands on it steps off first.
    for (animal in animals) {
        if (plan.slab(animal.at) != slab) continue
        val way = animal.at - plan.slabs[slab].middle
        val far = way.long
        animal.speed = (if (far > 0.01f) way / far else V2(1f, 0f)) * (2 + plan.slabs[slab].size.long)
        animal.isSliding = true
        animal.goesHome = false
        animal.hasStoodAside = true
        animal.highSpeed = max(animal.highSpeed, 1.2f)
    }
}

private fun FloorWorld.rise(held: FloorHeld, dt: Float): Boolean {
    val to = if (held.isReleased) 0f else 1f
    held.rise.step(to, if (to > 0) 3f else 2.5f, if (isCalm) 1f else if (to > 0) 0.78f else 0.72f, dt)
    if (held.isReleased && held.up <= 0.001f) {
        land(isQuiet = false)
        return true
    }
    if (abs(held.up - to) + abs(held.rise.speed) > 0.003f) return true
    held.rise.rest(to)
    return false
}

/** Home, once and hard. */
private fun FloorWorld.land(isQuiet: Boolean) {
    val was = held ?: return
    held = null
    for (animal in animals) {
        if (!animal.hasStoodAside) continue
        animal.hasStoodAside = false
        animal.goesHome = true
    }
    if (isQuiet) return
    val force = clamp(-was.rise.speed / 9, 0.2f, 1f)
    told += FloorTold.Lands(force)
    rock(was.slab, force)
    under = was.slab
}

private fun FloorWorld.push(held: FloorHeld, dt: Float): Boolean {
    val most = if (opens(held.slab)) 1f else FloorHeld.CLOSED
    if (held.isGoing || held.isReleased) return false
    val giving = held.giving
    val pinched = held.pinched
    if (pinched != null) {
        giving.rest(min(most, pinched))
    } else if (held.isPressed) {
        giving.rest(min(most, giving.at + dt / FloorHeld.GIVES))
    } else {
        giving.step(0f, 2.5f, if (isCalm) 1f else 0.6f, dt)
        if (giving.at < 0) giving.rest(0f)
        giving.at = min(0.75f * most, giving.at)
        if (giving.at < 0.002f && abs(giving.speed) < 0.02f) giving.rest(0f)
    }
    val isStuck = most < 1 && (held.isPressed || pinched != null) && giving.at >= most
    if (isStuck && !held.isStuck) told += FloorTold.Stuck
    held.isStuck = isStuck
    if (giving.at >= 1) goThrough()
    return giving.at > 0 && !isStuck && held.pinched == null
}
private fun FloorWorld.go(held: FloorHeld, dt: Float): Boolean {
    val to = if (held.isGoing) 1f else 0f
    if (held.through == to) return false
    held.through = if (isCalm) to else clamp(held.through + dt * if (held.isGoing) 2.1f else -2.5f, 0f, 1f)
    return true
}
private fun FloorWorld.swing(held: FloorHeld, dt: Float): Boolean {
    if (held.from != null && !held.isGoing) return false
    if (!isCalm && held.arrives(dt)) return true
    if (isCalm) held.stopSwinging()
    val turning = held.turning
    if (turning.at < 0 && held.along < 1 && held.turnsTo == 0f && !held.isReleased) {
        // It comes round as its squares come back.
        turning.rest(min(turning.at + dt * 3, -(1 - held.along) * (FloorHeld.TAKES - 0.04f) - 0.04f))
    } else {
        turning.step(held.turnsTo, held.comesHz, if (isCalm) 1f else 0.62f, dt)
    }
    val tipping = held.tipping
    tipping.step(0f, 1.6f, if (isCalm) 1f else 0.5f, dt)
    if (abs(turning.speed) + abs(tipping.speed) + abs(turning.at - held.turnsTo) + abs(tipping.at) > 0.005f) return true
    turning.rest(held.turnsTo)
    tipping.rest(0f)
    held.stopSwinging()
    return false
}
private fun FloorWorld.play(held: FloorHeld, dt: Float): Boolean {
    if (held.isBeingPlayed) {
        val isBusy = abs(held.alongTo - held.along) > 0.001f || held.settled > 0.001f
        held.along = ease(held.along, held.alongTo, 26f, dt)
        held.settled = if (isBusy) ease(held.settled, 0f, 16f, dt) else 0f
        return isBusy
    }
    if (held.along < 1) {
        // Quick at first and slower near the end, as somebody solving is not.
        held.along = min(1f, held.along + dt * if (isCalm) 9f else 0.7f + (1 - held.along) * 1.6f)
        return true
    }
    if (held.settled >= 1) return false
    held.settled = min(1f, held.settled + dt * 2.4f)
    return true
}

// Where it is

/** Facing the reader: the camera's own three ways as a turn. It is a lean about the way across. */
private val FACING = Quat.round(atan2(FloorCamera.UP.z, FloorCamera.UP.y), X)

/** The crystal as it stands on the floor or is held, a puzzle in it or not. */
val FloorWorld.crystalPose: FloorPose
    get() {
        val low = FloorPose(V3(crystal.at.x, -crystal.at.y, crystal.high + 0.004f), Quat.NONE, crystalSize)
        val held = held?.takeIf { it.up > 0.001f } ?: return low
        val u = min(1.06f, held.up)
        val k = clamp(u, 0f, 1f)
        val hand = hand
        val from = camera.see(low.at, frame)
        val seen = from.at + (hand.middle - from.at) * u
        // Nearer the reader, though no larger for that: its size is told in points.
        val eye = camera.eye(frame)
        val away = (eye - low.at).dot(FloorCamera.NEAR) * mix(1f, 0.55f, k)
        val focal = frame.focal
        val ray = FloorCamera.RIGHT * ((seen.x - frame.size.x / 2) / focal) - FloorCamera.UP * ((seen.y - frame.size.y / 2) / focal)
        val size = mix(low.size * from.scale, hand.radius, u) * away / focal
        val turn = Quat.NONE.toward(FACING * Quat.round(held.turn, Y) * Quat.round(held.tipping.at, X), k)
        // In the hand it is turned about its middle, and not about its foot.
        val back = turn.act(V3(0f, 0f, FloorShapes.CRYSTAL_HIGH * 0.42f * size * k))
        return FloorPose(eye + (ray - FloorCamera.NEAR) * away - back, turn, size)
    }

/** The crystal's light behind the puzzle it holds: how strong, and where that is brightest, across and down. */
val FloorWorld.behind: V3
    get() {
        val held = held ?: return V3.ZERO
        return V3(
            smooth(0.15f, 0.8f, held.up) * (if (isDark) 0.92f else 0.72f) * lamp, clamp(0.5f - sin(held.turn) * 0.62f, 0.02f, 0.98f),
            clamp(0.47f - sin(held.tipping.at) * 0.7f, 0.05f, 0.95f),
        )
    }

/** How much darker the floor is behind a puzzle in the hand. */
val FloorWorld.dim: Float get() = 0.42f * lifted
