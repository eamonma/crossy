// Air hockey on the crew's floor. A low wall comes up round a part of the puzzles, the same rink whatever the crew has
// solved; the table goes down until its top is level with the ice, and its ring is the circle in the middle; and the
// crystal is the puck. When the wall goes down again everything is where it was. The twin of iOS FloorHockey. Pure.

package crossy.floor

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/** A mallet as it stands: the middle of its foot (FloorCamera) and its radius, in places. */
class MalletPose internal constructor(val at: V3, val size: Float)

class FloorHockey internal constructor(
    val match: HockeyMatch,
    /** The animal at the far end, by the title it stands for. Null on a floor with none, where the mallet plays by itself. */
    kind: String?,
    internal val kept: Kept, internal var view: FloorCamera, internal val isCalm: Boolean,
) {
    /** Everything as it was, to come back to. */
    internal class Kept(
        var camera: FloorCamera, var at: V2, var high: Float,
        /** The crystal's radius and the table's, in points of the screen. */
        var crystal: Float, var table: Float,
        /** Where each mallet stood, or is to stand again. Null for one that comes up out of the ice. */
        var near: Seen?, var far: Seen?,
    )

    /** Something on the screen: where, how large in points, and how high it stands on the floor. */
    internal class Seen(val at: V2, val points: Float, val high: Float)

    /** The wall that had shown itself before the mallet was taken: its middle and half its sides on the screen, and its height
     *  all round. */
    internal class Stood(val at: V2, val half: V2, val heights: FloatArray)

    var kind: String? = kind
        internal set

    /** Whoever has just got off the far mallet, and how much of that one is still there; and how much of who is on it. */
    internal var off: String? = null
    internal var offMuch = 0f
    internal var on = 1f
    internal var animalFrom = V2.ZERO
    internal var stood: Stood? = null

    /** The finger that took the mallet, while the wall comes up. */
    internal var finger: V2? = null

    /** How far it has come, 0 to 1, and whether it is going. */
    internal var along = 0f
    var isLeaving = false
        internal set

    /** The glass in a hand, on its way to its seat or back from there. */
    internal var glass: V2? = null
    internal var isGlassHeld = false

    /** Whose goal has just been scored in, and how much of that is still seen. */
    var lit: HockeySide? = null
        internal set
    var litMuch = 0f
        internal set

    /** How far the light over it has become its own. */
    val lighted: Float get() = if (isCalm) viewed else smooth(0.1f, 1f, along)

    /** The wall is up and the game is on. */
    val isUp: Boolean get() = along >= 1 && !isLeaving

    internal fun pass(dt: Float) {
        val takes = if (isCalm) CALM else if (isLeaving) DOWN else UP
        along = clamp(along + dt / takes * if (isLeaving) -1 else 1, 0f, 1f)
    }

    /** With less motion nothing moves: all of it fades out and in again. */
    private fun amount(e: Float): Float = if (isCalm) (if (along >= 0.5f) 1f else 0f) else e
    internal val viewed: Float get() = amount(swept(clamp(along / 0.92f, 0f, 1f)))

    /** How much of the ice, the wall and the mallets is there. */
    val iced: Float get() = amount(smooth(0f, 0.62f, along))

    /** How far down the glass is, by a goal or on its way up from under the ice, 0 to 1. */
    internal val isDown: Float get() = clamp((-match.shown.glassZ / HockeyMatch.DEEP).toFloat(), 0f, 1f) * viewed
    val walled: Float get() = amount(smooth(0.3f, 1f, along))
    internal val malleted: Float get() = amount(smooth(0.5f, 1f, along))

    /** How much of the picture has faded into the ground. */
    val veil: Float get() = if (isCalm) smooth(0f, 1f, 1 - abs(2 * along - 1)) else 0f

    /** Half the rink inside its wall, in places. */
    val half: V2 get() = halfOf(match.rink)

    /** The wall that was there already comes with it, where it is on the screen. */
    internal fun stand(fence: HockeyFence, camera: FloorCamera, frame: FloorFrame) {
        stood = Stood(
            camera.see(V3(fence.middle.x, -fence.middle.y, 0f), frame).at, fence.half * camera.scale, FloatArray(HockeyFence.CELLS).also(fence::profile),
        )
    }

    companion object {
        /** How high the ice is over the puzzles, in places, and how high the wall and the mallets are over that. */
        const val ICE = 0.014f
        const val WALL_HIGH = 0.115f
        const val WALL_THICK = 0.108f
        const val POCKET = 0.3f
        val MALLET = (HockeyMallet.RADIUS / HockeyRink.PER_PLACE).toFloat()
        internal val PUCK = (HockeyPuck.RADIUS / HockeyRink.PER_PLACE).toFloat()

        /** How far ahead of the finger the mallet is, in points, so that it is seen. */
        internal val AHEAD = HockeyNumbers.own.door.ahead

        /** Seconds it takes to come and to go, and either with less motion. */
        private const val UP = 0.95f
        private const val DOWN = 0.8f
        private const val CALM = 0.5f

        internal fun halfOf(rink: HockeyRink) = V2((rink.halfWidth / HockeyRink.PER_PLACE).toFloat(), (rink.halfLength / HockeyRink.PER_PLACE).toFloat())

        /** Where a point of the rink is on the floor. */
        internal fun place(x: Double, y: Double, rink: HockeyRink) =
            V2(((x - rink.middleX) / HockeyRink.PER_PLACE).toFloat(), ((y - rink.middleY) / HockeyRink.PER_PLACE).toFloat())
        internal fun pointX(p: V2, rink: HockeyRink): Double = p.x * HockeyRink.PER_PLACE + rink.middleX
        internal fun pointY(p: V2, rink: HockeyRink): Double = p.y * HockeyRink.PER_PLACE + rink.middleY
    }
}

/** The middle of a mallet's foot, and its size, from where it stood to where it plays. */
internal fun FloorWorld.hockeyPose(side: HockeySide): MalletPose {
    val now = hockey!!
    val shown = now.match.shown
    val isNear = side == HockeySide.NEAR
    val on = if (isNear) FloorHockey.place(shown.mineX, shown.mineY, now.match.rink) else FloorHockey.place(shown.theirsX, shown.theirsY, now.match.rink)
    val from = if (isNear) now.kept.near else now.kept.far
    val e = now.viewed
    if (from == null || e >= 1) return MalletPose(V3(on.x, -on.y, FloorHockey.ICE - (1 - now.malleted) * 0.24f), FloorHockey.MALLET)
    // On the screen it goes evenly from the one to the other, however the view goes.
    val seen = from.at + (now.view.see(V3(on.x, -on.y, FloorHockey.ICE), frame).at - from.at) * e
    val high = mix(from.high, FloorHockey.ICE, e)
    val at = camera.onLevel(seen, high, frame)
    return MalletPose(V3(at.x, -at.y, high), mix(from.points, FloorHockey.MALLET * now.view.scale, e) / camera.scale)
}
private fun FloorWorld.seen(pose: MalletPose?, by: FloorCamera): FloorHockey.Seen? =
    pose?.let { FloorHockey.Seen(by.see(it.at, frame).at, it.size * by.scale, it.at.z) }

/** The rink as it is drawn: its middle, and how much larger than its own size, across and along. */
class RinkStands internal constructor(val middle: V2, val size: V2)

/** A wall that had shown itself stands on the screen where it was while the floor comes nearer under it. */
val FloorWorld.rinkStands: RinkStands
    get() {
        val now = hockey ?: return fence?.let { RinkStands(it.middle, it.half / rinkHalf) } ?: PLAIN_RINK
        val stood = now.stood?.takeIf { now.viewed < 1 } ?: return PLAIN_RINK
        val e = now.viewed
        val middle = now.view.see(V3.ZERO, frame).at
        val half = now.half * now.view.scale
        return RinkStands(camera.floor(stood.at + (middle - stood.at) * e, frame), (stood.half + (half - stood.half) * e) / camera.scale / now.half)
    }
private val PLAIN_RINK = RinkStands(V2.ZERO, V2(1f, 1f))
private val RINK = HockeyRink()
val FloorWorld.rink: HockeyRink get() = hockey?.match?.rink ?: RINK

/** Half the rink inside its wall, in places. */
val FloorWorld.rinkHalf: V2 get() = FloorHockey.halfOf(rink)

/** How high the wall is all round, and what of it stands in the two gaps, which it has none of in play. False for none of
 *  either. */
fun FloorWorld.wallHeights(wall: FloatArray, gaps: FloatArray): Boolean {
    val now = hockey
    if (now == null) {
        val fence = fence ?: return false
        fence.profile(wall)
        wall.copyInto(gaps)
        return true
    }
    val stood = now.stood?.takeIf { !now.isLeaving }
    val up = now.walled
    if (stood == null) {
        wall.fill(up)
        gaps.fill(0f)
        return true
    }
    val left = 1 - smooth(0f, 0.7f, now.along)
    for (i in wall.indices) {
        wall[i] = max(stood.heights[i], up)
        gaps[i] = stood.heights[i] * left
    }
    return true
}

/** The view with all of the rink in it. A short phone sees it smaller, with floor at its sides. */
internal fun FloorWorld.rinkView(rink: HockeyRink = RINK): FloorCamera {
    val room = FloorFrame(frame.size, top = hockeyRoom.x, left = 3f, bottom = hockeyRoom.y, right = 3f)
    val wide = FloorHockey.halfOf(rink).x + FloorHockey.WALL_THICK
    val tall = FloorHockey.halfOf(rink).y + FloorHockey.POCKET
    return FloorCamera.whole(FloorBox(-wide, -tall, wide, tall), room)
}

/** The screen is another size. The rink stays the one it was. */
internal fun FloorWorld.fitHockey() {
    val now = hockey ?: return
    now.view = rinkView(now.match.rink)
    now.kept.camera = whole
    if (now.isUp) camera = now.view
}

// On and off

/** The wall comes up, with this animal at the far end, by the title it stands for, or whoever is nearest the table. [stopped]
 *  goes on where it was, unless whoever that was against is no longer here. */
fun FloorWorld.playHockey(against: String? = null, stopped: HockeyStopped? = null) {
    if (hockey != null) return
    val far = malletPose(HockeySide.FAR)
    val stoodNear = seen(malletPose(HockeySide.NEAR), camera)
    val stoodFar = seen(far, camera)
    if (held != null) putDown()
    playing = null
    takes = null
    rider = null
    isRaised = false
    turning.letGo(0f)
    val player = whoPlays(stopped?.kind ?: against)
    val style = HockeyStyle.of(player?.kind.orEmpty())
    val goesOn = stopped?.takeIf { it.kind == player?.kind && it.match.rink == RINK }?.match
    val match = goesOn ?: HockeyMatch(RINK, style, doors.seed)
    if (goesOn != null) {
        match.isHandDown = false
        match.stop()
    }
    doors.seed = doors.seed * 1_664_525 + 1_013_904_223
    val now = FloorHockey(
        match, player?.kind, FloorHockey.Kept(camera, crystal.at, crystal.high, crystalSize * camera.scale, table.radius * camera.scale, stoodNear, stoodFar), rinkView(), isCalm,
    )
    if (player != null) {
        // By the far mallet: how far from it, in points.
        now.animalFrom = if (far == null) player.at else (player.at - V2(far.at.x, -far.at.y + far.size * 0.22f)) * camera.scale
        player.isSliding = false
        player.goesHome = false
        if (!isCalm) player.highSpeed = 3.4f
    }
    hockey = now
    fence = null
    crystal.hold = null
    crystal.goal = null
    crystal.speed = V2.ZERO
}

/** Which of the herd that is, or whoever is nearest the table. */
private fun FloorWorld.whoPlays(kind: String?): FloorAnimal? {
    val here = animals.filter { !it.isLeaving && it.here > 0.5f }
    return here.firstOrNull { it.kind == kind } ?: here.minByOrNull { it.at.long }
}
private val FloorWorld.player: FloorAnimal? get() = hockey?.kind?.let(::one)

/** One of the herd, by the title it stands for. */
internal fun FloorWorld.one(kind: String): FloorAnimal? {
    for (i in animals.indices) if (animals[i].kind == kind) return animals[i]
    return null
}

/** The wall goes down, and the crystal goes home to its seat. */
fun FloorWorld.leaveHockey() {
    val now = hockey?.takeIf { !it.isLeaving } ?: return
    now.isLeaving = true
    now.isGlassHeld = false
    now.lit = null
    now.glass = crystal.at
    // Home is its seat, wherever it was before.
    val kept = now.kept
    val scale = kept.camera.scale
    val radius = tableLarge(scale)
    kept.at = V2.ZERO
    kept.table = radius * scale
    kept.high = radius * FloorShapes.TABLE_TOP
    kept.crystal = max(0.24f * scale, 27f)
    crystal.isOnTable = true
    crystal.isLanding = false
    crystal.seated.rest(1f)
    raised.rest(0f)
    // The mallets are put back by the table, or go down into the ice when they are not to stay.
    now.stood = null
    val stays = doors.isOut && doors.isOn
    val bearer = mallets?.bearer
    mallets = if (stays) FloorMallets().also { it.bearer = bearer } else null
    kept.near = if (stays) seen(besideTable(HockeySide.NEAR, scale), kept.camera) else null
    kept.far = if (stays) seen(besideTable(HockeySide.FAR, scale), kept.camera) else null
}
private fun FloorWorld.endHockey() {
    val was = hockey ?: return
    player?.let {
        it.goesHome = true
        it.leaning.rest(0f)
    }
    hockey = null
    // The screen may have been turned meanwhile.
    camera = if (was.kept.camera.scale <= whole.scale * 1.001f) whole else was.kept.camera
    welcome.rest(1f)
    crystal.at = V2.ZERO
    crystal.speed = V2.ZERO
    crystal.rise.rest(table.top)
    told += FloorTold.Table(0.4f)
}

/** The match as it is, if there is one to go on with: it has begun, and nobody has won. */
val FloorWorld.stoppedHockey: HockeyStopped?
    get() = hockey?.takeIf { !it.isLeaving && it.match.hasBegun && it.match.winner == null }?.let { HockeyStopped(it.kind, it.match) }

// Another animal

/** Everyone here who could have the far end, by the title each stands for, once each. */
val FloorWorld.hockeyPlayers: List<String> get() = animals.filter { !it.isLeaving && it.here > 0.5f }.map { it.kind }.distinct()

/** Every animal is up, and any of them could play. */
val FloorWorld.isHerdUp: Boolean get() = animals.all { it.isLeaving || it.here > 0.5f }

/** Where the far mallet is on the screen while another animal may be chosen for it, and how large in points. */
val FloorWorld.farMallet: FloorHandAt?
    get() {
        val now = hockey?.takeIf { it.isUp && it.match.canSeat && animals.isNotEmpty() } ?: return null
        val shown = now.match.shown
        return FloorHandAt(onScreen(FloorHockey.place(shown.theirsX, shown.theirsY, now.match.rink), FloorHockey.ICE), FloorHockey.MALLET * camera.scale)
    }

/** This animal has the far end from here, with the wall still up, in a new match. False in the middle of a point. */
fun FloorWorld.seatHockey(kind: String): Boolean {
    val now = hockey?.takeIf { it.isUp && it.kind != kind } ?: return false
    val next = whoPlays(kind) ?: return false
    if (!now.match.seat(HockeyStyle.of(next.kind))) return false
    now.off = now.kind
    now.offMuch = 1f
    player?.highSpeed = 2f
    now.kind = next.kind
    now.on = 0f
    next.isSliding = false
    next.goesHome = false
    return true
}

/** A call has come, or the phone is locked. */
fun FloorWorld.stopHockey() {
    hockey?.match?.stop()
}

// Under a hand

/** The finger is here on the screen, and the mallet is ahead of it. [isFirst] for one that has just come down. [time], in
 *  seconds, for every place it was at since the last frame. */
fun FloorWorld.pointHockey(p: V2, isFirst: Boolean = false, time: Double = Double.NaN) {
    val now = hockey ?: return
    if (!now.isUp) {
        now.finger = p
        return
    }
    val rink = now.match.rink
    val on = camera.onLevel(p - V2(0f, FloorHockey.AHEAD), FloorHockey.ICE, frame)
    val x = FloorHockey.pointX(on, rink)
    val y = FloorHockey.pointY(on, rink)
    if (isFirst && lengthOf(now.match.shown.mineX - x, now.match.shown.mineY - y) > 40) now.match.place(x, y) else now.match.point(x, y, time)
}
fun FloorWorld.holdHockey(isDown: Boolean) {
    hockey?.match?.isHandDown = isDown
}

/** Whether a point of the screen is on the glass as it lies still, for a finger to put it back in its seat. */
fun FloorWorld.takesGlass(p: V2): Boolean =
    hockey?.let { it.isUp && it.match.isStill } == true && p.far(onScreen(crystal.at, FloorHockey.PUCK * 0.4f)) < 30
fun FloorWorld.dragGlass(p: V2) {
    val now = hockey?.takeIf { it.isUp } ?: return
    val most = now.half.grown(-FloorHockey.PUCK)
    now.glass = camera.onLevel(p, FloorHockey.ICE, frame).clamped(-most, most)
    now.isGlassHeld = true
}
fun FloorWorld.letGoGlass() {
    val now = hockey ?: return
    val glass = now.glass ?: return
    now.isGlassHeld = false
    if (glass.long < table.radius * 1.15f) leaveHockey()
}

// Time

/** How much of an animal is there. While the wall is up only the one that plays is. */
fun FloorWorld.presence(index: Int): Float {
    val animal = animals[index]
    val now = hockey ?: return animal.here * figures
    return animal.here * if (animal === player) now.on else if (now.off == animal.kind) now.offMuch else figures
}

/** The player's feet, on the mallet it plays with. */
internal fun FloorWorld.standsOnMallet(index: Int): Float? {
    val now = hockey ?: return null
    if (animals[index] !== player && now.off != animals[index].kind) return null
    val far = hockeyPose(HockeySide.FAR)
    return max(0f, far.at.z) + FloorShapes.MALLET_STAND * far.size * now.malleted
}

/** One frame of it. False once nothing moves. */
internal fun FloorWorld.stepHockey(seconds: Float): Boolean {
    val now = hockey!!
    var isBusy = false
    if (now.along < 1 || now.isLeaving) {
        isBusy = true
        now.pass(seconds)
        if (now.isLeaving && now.along <= 0) {
            endHockey()
            return true
        }
        val e = now.viewed
        val from = now.kept.camera
        val to = now.view
        camera = FloorCamera(from.at + (to.at - from.at) * e, from.scale * (to.scale / from.scale).pow(e))
        val finger = now.finger
        if (finger != null && !now.isLeaving) {
            // It is under the finger already when the wall is up.
            val at = to.onLevel(finger - V2(0f, FloorHockey.AHEAD), FloorHockey.ICE, frame)
            now.match.place(FloorHockey.pointX(at, now.match.rink), FloorHockey.pointY(at, now.match.rink))
        }
    } else if (now.glass == null) {
        isBusy = now.match.advance(seconds.toDouble())
    } else if (!now.isGlassHeld) {
        isBusy = true
    }
    hear(now)
    putGlass(now, seconds)
    if (now.lit != null) {
        isBusy = true
        now.litMuch -= seconds / 1.1f
        if (now.litMuch <= 0) now.lit = null
    }
    if (now.on < 1 || now.off != null) {
        isBusy = true
        now.on = min(1f, now.on + seconds / 0.3f)
        now.offMuch -= seconds / 0.35f
        if (now.offMuch <= 0) now.off = null
    }
    val n = max(1, ceil(seconds * 120 - 1e-4f).toInt())
    val dt = seconds / n
    repeat(n) {
        isBusy = stepTurning(dt) || isBusy
        isBusy = stepBell(dt) || isBusy
        isBusy = stepLight(dt) || isBusy
        isBusy = stepPlayer(now, dt) || isBusy
    }
    val there = if (now.isLeaving && !now.isCalm) 1 - now.walled else if (now.isCalm) 1 - now.iced else 0f
    if (figures != there) {
        isBusy = true
        figures = if (abs(figures - there) < 0.01f) there else ease(figures, there, 9f, seconds)
    }
    return isBusy
}

/** The crystal is where the puck is. */
private fun FloorWorld.putGlass(now: FloorHockey, seconds: Float) {
    val shown = now.match.shown
    var at = FloorHockey.place(shown.glassX, shown.glassY, now.match.rink)
    val glass = now.glass
    if (glass != null) {
        if (!now.isGlassHeld && !now.isLeaving) {
            // Put down anywhere else it goes back where it lay.
            val next = glass + (at - glass) * (1 - exp(-seconds * 14))
            now.glass = if (next.far(at) < 0.003f) null else next
            at = next
        } else {
            at = glass
        }
    }
    val e = now.viewed
    val kept = now.kept
    val was = crystal.at
    crystal.at = kept.at + (at - kept.at) * e
    crystal.rise.rest(kept.high * (1 - e) + (FloorHockey.ICE + (shown.glassZ / HockeyRink.PER_PLACE).toFloat()) * e)
    crystal.speed = if (now.isUp) (crystal.at - was) / max(seconds, 1e-4f) else V2.ZERO
}
private fun FloorWorld.hear(now: FloorHockey) {
    for (event in now.match.takeEvents()) when (event) {
        is HockeyEvent.Hit -> {
            told += FloorTold.Puck(event.force, isMine = event.by == HockeySide.NEAR)
            if (event.by == HockeySide.FAR && !isCalm) player?.squashing?.speed = 1 + 2.4f * event.force
        }
        is HockeyEvent.Wall -> told += FloorTold.Rink(event.force, event.side)
        is HockeyEvent.Miss -> told += FloorTold.Post(event.force)
        is HockeyEvent.Goal -> {
            told += FloorTold.Goal(isMine = event.at == HockeySide.FAR)
            now.lit = event.at
            now.litMuch = 1f
            // It is glad of its own, and of all five a little more.
            if (event.at == HockeySide.NEAR) player?.highSpeed = if (now.match.winner == HockeySide.FAR) 2.6f else 1.7f
        }
        HockeyEvent.Over -> told += FloorTold.Rink(0.2f, 0)
    }
}

/** Whoever plays goes where its mallet goes, and leans as that does. */
private fun FloorWorld.stepPlayer(now: FloorHockey, dt: Float): Boolean {
    val player = player ?: return stepHerd(dt, V2.ZERO)
    val mallet = hockeyPose(HockeySide.FAR)
    val was = player.at
    val to = V2(mallet.at.x, -mallet.at.y + mallet.size * 0.22f)
    if (now.kept.far != null) {
        // It is by the far mallet already, and gets up on that as it goes.
        val from = if (now.isLeaving) V2(0f, -(FloorHockey.MALLET * now.view.scale + 18)) else now.animalFrom
        player.at = to + from / camera.scale * (1 - now.viewed)
    } else {
        player.at = now.animalFrom + (to - now.animalFrom) * if (now.isLeaving) 1f else now.viewed
    }
    val isBusy = stepHerd(dt, V2.ZERO)
    if (!now.isUp || isCalm) return isBusy
    val lean = clamp((player.at.x - was.x) / dt * 0.05f, -0.22f, 0.22f)
    val next = ease(player.lean, lean, 9f, dt)
    if (abs(next) <= 0.002f && abs(lean) <= 0.002f) return isBusy
    player.leaning.rest(next)
    return true
}
