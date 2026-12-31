// The floor as it moves: the crystal, the table that comes up to hold it, the slabs that rock as it goes over them,
// the animals, and the light. Stepped with the time passed in. What is felt on the way is told (`FloorTold`), and
// nothing here knows of a screen, a clock or a hand. Pure. The twin of iOS FloorWorld, number for number.
//
// The parts of it in other files are extensions: a puzzle in the hand (FloorHeld), the table (FloorTabletop) and the
// animals (FloorHerd).

package crossy.floor

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/** Where something is, which way round, and how large. */
data class FloorPose(val at: V3, val turn: Quat, val size: Float)

class FloorWorld(
    val plan: FloorPlan,
    /** The colour each slab gives the light that goes through it. Null for one with no colours yet. */
    var tones: List<V3?>,
    val inHand: FloorInHand,
) {
    /** [slab]: the one it stands for, by its place in the plan. [spot]: where it stands on the floor. */
    data class Standing(val kind: String, val slab: Int, val spot: V2)

    class Rocking internal constructor(
        /** How it was set by hand: never quite level, never quite square. */
        val level: V2,
        val turn: Float,
    ) {
        internal val across = Spring()
        internal val up = Spring()
        internal val down = Spring()

        /** How far it has tipped about the way across and the way up, and how far down it is. */
        val tilt: V2 get() = V2(across.at, up.at)
        val sink: Float get() = down.at
        internal var isMoving = false

        /** How it lies while nothing moves it, which is nearly always. */
        internal val still: Quat = lies(level)

        /** The same dead flat, as it lies under the ice of a rink. */
        internal val flat: Quat = lies(V2.ZERO)
        internal fun lies(tilt: V2): Quat = Quat.round(-turn, Z) * Quat.round(-tilt.x, X) * Quat.round(tilt.y, Y)
    }

    /** [sunk]: how far down it has gone, for its top to be level with the ice of a rink. */
    data class Table(val radius: Float, val sunk: Float = 0f) {
        val top: Float get() = radius * FloorShapes.TABLE_TOP
    }

    var frame = FloorFrame(V2(1f, 1f))
        set(value) {
            if (field == value) return
            field = value
            fit()
        }

    /** All of the floor in view. It is fitted when the screen changes and never while the table turns: a view that moved
     *  would move the table under the finger that turns it. */
    private fun fit() {
        val wasWhole = !isNear
        whole = FloorCamera.whole(plan.edges, frame)
        if (hockey != null) fitHockey() else if (wasWhole) camera = whole
        if (doors.isOn) placeMallets()
        if (fence == null) return
        fence = null
        mallets?.isReady = false
    }
    var camera = FloorCamera(V2.ZERO, 60f)
    var whole = FloorCamera(V2.ZERO, 60f)
        private set

    /** Less motion was asked for. */
    var isCalm = false
    var isDark = false

    /** How far the phone is tipped from how it is held, each way, about -1 to 1. */
    var tip = V2.ZERO

    val crystal = FloorCrystal()
    val rocking: List<Rocking> = plan.slabs.map { slab ->
        Rocking(V2(lot(slab.middle, 1f), lot(slab.middle, 2f)) * 0.016f, lot(slab.middle, 3f) * 0.012f)
    }

    /** How far each slab's colours have come up. */
    val painted = FloatArray(plan.slabs.size) { 1f }
    private var colours: List<Boolean>? = null
    internal val animals = ArrayList<FloorAnimal>()
    val herd: List<FloorAnimal> get() = animals

    /** Which of the herd is on the crystal. */
    var rider: Int? = null
        internal set
    internal val told = ArrayList<FloorTold>()

    /** Which puzzles have a room this reader may go into. */
    var canOpen: List<Boolean> = emptyList()

    /** The puzzle up in the crystal, and the one it is on its way to. */
    var held: FloorHeld? = null
        internal set
    var takes: Int? = null
        internal set

    /** The table turned back in time, and how much of each slab is there now. A slab goes and comes by itself in a
     *  quarter of a second, whatever the table does meanwhile. */
    val turning = FloorTurning(plan.slabs.size)
    val here = FloatArray(plan.slabs.size) { 1f }

    /** The same with nothing eased, and whether any of them is on its way. */
    internal val laying = FloatArray(plan.slabs.size) { 1f }
    internal var isLaying = false

    /** How many puzzles there are, as the table has it. */
    val shown: Int get() = turning.shown

    /** Puzzles have gone or come since who stands where was last asked, where the table was a moment ago, and how long it
     *  has been still. */
    internal var isStirred = false
    internal var turnedTo = 0f
    internal var stillFor = 0f

    /** The whole floor plays. */
    var playing: FloorPerformance? = null
        internal set

    /** How much of the animals is there. They step off while the floor plays. */
    var figures = 1f
        internal set

    /** The bell under the floor. */
    val bell = FloorBell()

    /** How far the table is up to be turned, and whether it is to be. */
    internal val raised = Spring()
    var isRaised = false
        internal set

    /** The months, under a slow hand. */
    val rings = FloorRings(plan.slabs.size)

    /** Air hockey, while it is on; how it is come by; and the points over (x) and under (y) its rink. */
    var hockey: FloorHockey? = null
        internal set
    val doors = HockeyDoors()
    var hockeyRoom = V2.ZERO

    /** The two mallets by the table, once somebody has brought them, and the wall as it shows itself. */
    var mallets: FloorMallets? = null
        internal set
    var fence: HockeyFence? = null
        internal set

    /** How far round the table each chair is, for the mallets to stand clear of them. */
    var chairs: List<Float> = emptyList()
        set(value) {
            if (field == value) return
            field = value
            if (doors.isOn) placeMallets()
        }
    internal var malletNear = V2.ZERO
    internal var malletFar = V2.ZERO

    /** How far the table has come up to hold the crystal. */
    internal val welcome = Spring(1f)

    /** The slab the crystal was last over. */
    internal var under: Int? = null

    /** How strong its light is, and how far past its own that goes: 0 its own, 1 the whole floor. */
    private val lit = Spring()
    val lamp: Float get() = lit.at
    private val wide = Spring()
    val reach: Float get() = wide.at

    /** It was set down by hand, so the whole floor is lit until a touch. */
    private var isLighting = false

    /** Seconds left of the light going out over the floor when it is first seen. */
    private var swell = 1.5f

    /** The rim is to rock once, when everything has come to rest, and how long it has been. */
    private var isToRock = false
    private var restedFor = 0f
    private var tone = PLAIN
    private var tipped = V2.ZERO
    private var glideFrom: FloorCamera? = null
    private var glideAlong = 0f

    init {
        crystal.rise.rest(table.top)
    }

    /** Which slabs have their colours. The first ones are there, and later ones come up. */
    fun paint(has: List<Boolean>) {
        if (colours == null) for (i in painted.indices) painted[i] = if (has[i]) 1f else 0f
        colours = has
    }
    private fun stepColours(dt: Float): Boolean {
        val colours = colours ?: return false
        var isBusy = false
        for (i in painted.indices) {
            val to = if (colours[i]) 1f else 0f
            if (painted[i] == to) continue
            isBusy = true
            painted[i] = if (isCalm || abs(painted[i] - to) < 0.004f) to else ease(painted[i], to, 5f, dt)
        }
        return isBusy
    }

    fun takeTold(): List<FloorTold> = if (told.isEmpty()) emptyList() else told.toList().also { told.clear() }

    // How large things are

    /** The crystal's foot off the table, and in its seat, is never too small to take hold of. */
    private val free: Float get() = max(0.66f, 43 / camera.scale)
    private val seat: Float get() = max(0.24f, 27 / camera.scale)

    /** The table at rest, and come up to hold the crystal, with its rim and chairs clear all round. */
    private val tableSmall: Float get() = max(TABLE_RADIUS, 20 / camera.scale)
    private val tableLarge: Float get() = tableLarge(camera.scale)
    internal fun tableLarge(scale: Float): Float = max(max(TABLE_RADIUS, 20 / scale), max(0.24f, 27 / scale) / 0.6f)

    /** Up to be turned: large enough for a finger in the dimple of its rim, on any screen. */
    internal fun tableUp(scale: Float): Float =
        max(tableLarge(scale) * 1.05f, clamp(min(frame.size.x, frame.size.y) * 0.25f, 96f, 140f) / scale)

    /** It makes room for the picture they all make at the end. */
    private val leaves: Float get() = max(0.001f, 1 - (playing?.picture ?: 0f) * 1.2f)

    val table: Table
        get() {
            val now = hockey ?: return Table(mix(mix(tableSmall, tableLarge, max(0f, welcome.at)), tableUp(camera.scale), max(0f, raised.at)) * leaves)
            val radius = mix(now.kept.table, 0.4f * now.view.scale, now.viewed) / camera.scale
            return Table(radius, sunk = now.iced * (radius * FloorShapes.TABLE_TOP - FloorHockey.ICE - 0.006f))
        }

    /** The radius of the crystal's foot. */
    val crystalSize: Float
        get() = hockey?.let { mix(it.kept.crystal, FloorHockey.PUCK * it.view.scale, it.viewed) / camera.scale }
            ?: mix(free, mix(seat, tableUp(camera.scale) * 0.6f, max(0f, raised.at)) * leaves, clamp(crystal.seated.at, 0f, 1.04f))
    internal val width: Float get() = width(camera.scale)

    fun onScreen(p: V2, high: Float = 0f): V2 = camera.see(V3(p.x, -p.y, high), frame).at
    fun onFloor(p: V2): V2 = camera.floor(p, frame)

    /** Whether a finger at this point of the screen has the crystal. */
    fun takesCrystal(p: V2): Boolean {
        val middle = camera.see(V3(crystal.at.x, -crystal.at.y, crystal.high + crystalSize * 0.45f), frame)
        return p.far(middle.at) < max(34f, crystalSize * middle.scale * 1.12f)
    }

    // Under a hand

    /** Somebody has come, and the crystal's light goes out over the floor. To whoever is new the rim [hints] that it
     *  turns, once everything has come to rest. The crystal is still the first thing to touch. */
    fun arrive(hints: Boolean = false) {
        if (isCalm || !crystal.isOnTable || plan.slabs.isEmpty()) return
        swell = 1.5f
        isToRock = hints
        restedFor = 0f
    }

    /** The phone is never quite still, so its tip does not count, and nor does the last of the light going home. */
    private val isAtRest: Boolean
        get() = swell == 0f && reach < 0.3f && crystal.speed == V2.ZERO && crystal.goal == null && held == null && playing == null && !isLaying

    /** Any touch at all. */
    fun touch() {
        playing?.stop()
        isToRock = false
        turning.stopRocking()
        isLighting = false
        swell = 0f
        glideFrom = null
        rings.handComes()
    }

    /** A finger takes the crystal where it stands. */
    fun press() {
        touch()
        takes = null
        crystal.goal = null
        crystal.speed = V2.ZERO
        crystal.hold = crystal.at
        crystal.isAtEdge = false
        doors.handComes()
    }

    /** The finger would have it here. */
    fun drag(p: V2) {
        if (crystal.isOnTable) raiseTable(false)
        crystal.isOnTable = false
        crystal.isLanding = false
        crystal.hold = p
        rings.handMoves()
        doors.handGoes(p * camera.scale)
    }

    /** Let go, the finger going at so many points a second. */
    fun letGo(points: V2) {
        if (crystal.hold == null) return
        crystal.hold = null
        if (crystal.isOnTable) {
            // Touched on its way down, it goes on down.
            if (crystal.isLanding) crystal.goal = V2.ZERO
            return
        }
        val fast = points.long
        flicked(fast)
        if (isAtTable && fast < 420) return sitDown()
        if (isCalm) {
            crystal.speed = V2.ZERO
            return
        }
        // Under a finger that had stopped it is still on its way, and goes on with what it had.
        if (fast > crystal.speed.long * camera.scale) crystal.slide(points, camera.scale)
        if (crystal.speed.long * camera.scale > 900) leaveRider(crystal.speed * 0.5f)
    }

    /** To a puzzle, by itself. */
    fun send(slab: Int) {
        touch()
        raiseTable(false)
        takes = null
        crystal.isOnTable = false
        crystal.isLanding = false
        crystal.hold = null
        crystal.goal = plan.slabs[slab].middle
    }

    /** Back in its place. */
    fun sitDown() {
        takes = null
        putBack()
        raiseTable(false)
        crystal.hold = null
        crystal.goal = V2.ZERO
        crystal.isOnTable = true
        crystal.isLanding = true
        isLighting = true
        if (rider != null) leaveRider(V2.ZERO, goesHome = true)
    }

    /** Whether a point of the floor is on the table. */
    private val isAtTable: Boolean get() = crystal.at.long < max(table.radius * 1.3f, 30 / camera.scale)

    // The view

    val isNear: Boolean get() = camera.scale > whole.scale * 1.001f

    /** Never while the table is turned: that would take the table from under the finger. */
    fun look(scale: Float, held: V2, under: V2) {
        if (turning.isAway && !turning.isRocking) return
        glideFrom = null
        camera = camera.moved(scale, held, under, whole, plan.edges, frame)
    }
    fun showAll() {
        if (!isNear) return
        glideFrom = camera
        glideAlong = 0f
    }
    private fun moveView(dt: Float): Boolean {
        val from = glideFrom ?: return false
        glideAlong = if (isCalm) 1f else min(1f, glideAlong + dt / 0.5f)
        val e = 1 - (1 - glideAlong).pow(3.2f)
        camera = FloorCamera(from.at + (whole.at - from.at) * e, from.scale * (whole.scale / from.scale).pow(e))
        if (glideAlong >= 1) glideFrom = null
        return true
    }

    // Time

    /** One frame. False once nothing moves, and then there is nothing more to draw. */
    fun step(seconds: Float): Boolean {
        doors.elapse(seconds)
        // A finger turns the table between two frames.
        rings.turns(turning.turn - turnedTo, seconds)
        if (hockey != null) {
            val fades = stepRings(seconds)
            return stepHockey(seconds) || fades
        }
        val n = max(1, ceil(seconds * 120 - 1e-4f).toInt())
        val dt = seconds / n
        var isBusy = moveView(seconds)
        isBusy = stepColours(seconds) || isBusy
        repeat(n) {
            val at = crystal.at
            val speed = crystal.speed
            var moves = stepCrystal(dt)
            moves = stepTable(dt) || moves
            moves = stepHeld(dt) || moves
            moves = stepTurning(dt) || moves
            moves = stepBell(dt) || moves
            moves = stepMallets(dt) || moves
            moves = stepFence(dt) || moves
            moves = stepPlaying(dt) || moves
            meet(at)
            moves = stepHerd(dt, (crystal.speed - speed) / dt) || moves
            moves = stepSlabs(dt) || moves
            moves = stepLight(dt) || moves
            moves = stepRings(dt) || moves
            isBusy = moves || isBusy
        }
        return hint(seconds) || isBusy
    }

    /** Seconds of rest, and then the rim rocks, once. */
    private fun hint(seconds: Float): Boolean {
        if (!isToRock) return false
        restedFor = if (isAtRest) restedFor + seconds else 0f
        if (restedFor >= RESTS) {
            isToRock = false
            turning.rock()
        }
        return true
    }

    private fun stepCrystal(dt: Float): Boolean {
        var isBusy = false
        val scale = camera.scale
        val hold = crystal.hold
        val goal = crystal.goal
        if (hold != null) {
            if (!crystal.isOnTable) {
                val aim = plan.nearest(hold)
                crystal.follow(aim, FloorCrystal.FOLLOWS_HZ, if (isCalm) 1f else FloorCrystal.FOLLOWS_DAMP, dt)
                val left = crystal.at.far(aim)
                isBusy = left > 0.0006f || crystal.speed.long > 0.003f
                if (!isBusy) {
                    crystal.at = aim
                    crystal.speed = V2.ZERO
                }
                if (aim.far(hold) < 0.02f) {
                    crystal.isAtEdge = false
                } else if (!crystal.isAtEdge && left < 0.06f) {
                    crystal.isAtEdge = true
                    told += FloorTold.Edge(clamp(crystal.speed.long * scale / 900, 0.25f, 0.8f))
                }
            }
        } else if (goal != null) {
            crystal.follow(goal, if (crystal.isOnTable) 2.6f else 1.7f, if (isCalm) 1f else 0.95f, dt)
            isBusy = true
            if (crystal.at.far(goal) < 0.002f && crystal.speed.long < 0.02f) {
                crystal.at = goal
                crystal.speed = V2.ZERO
                crystal.goal = null
            }
        } else if (crystal.speed != V2.ZERO) {
            isBusy = true
            crystal.glide(dt, scale)
            turnBack()
            if (crystal.speed.long * scale < FloorCrystal.SETTLES) {
                val slab = if (isAtTable) null else plan.closest(crystal.at)
                // It stops square on whatever it is nearly on already.
                if (slab != null && here[slab] > 0.5f) crystal.goal = plan.slabs[slab].middle else sitDown()
            }
        }
        return stand(dt) || isBusy
    }

    /** The floor's edge turns it back, and so does the table's foot, unless it comes slowly enough to go up. */
    private fun turnBack() {
        val scale = camera.scale
        if (meetsWall) {
            // Its rim meets the wall that comes up for it, and more of its speed comes back than from the floor's own edge.
            val edge = edge
            val way = edge.outside(crystal.at, crystalSize)
            val into = crystal.speed.dot(way)
            if (edge.far > 0 && into > 0) {
                crystal.at -= way * min(edge.far, into * 0.02f)
                crystal.speed -= way * (into * 1.6f)
                return meetFence(crystal.at + way * crystalSize, clamp(into * scale / 1500, 0.15f, 1f))
            }
        }
        val on = if (meetsWall) crystal.at else plan.nearest(crystal.at)
        var hit: V2? = null
        if (on != crystal.at) {
            hit = (crystal.at - on).let { it / it.long }
            crystal.at = on
        }
        val far = crystal.at.long
        val room = table.radius * 1.05f + crystalSize * 0.5f
        if (hit == null && far < room && far > 0.001f && crystal.speed.long * scale > 420) {
            hit = -crystal.at / far
            if (crystal.speed.dot(crystal.at) < 0) crystal.at *= room / far
        }
        if (hit == null) return
        val into = crystal.speed.dot(hit)
        if (into <= 0) return
        crystal.speed -= hit * (into * 1.32f)
        told += FloorTold.Edge(clamp(into * scale / 1500, 0.15f, 1f))
    }

    /** How high it stands: on the floor, or up over the table, on to which it is let down. */
    private fun stand(dt: Float): Boolean {
        val far = crystal.at.long
        val isHeld = crystal.hold != null && !crystal.isOnTable
        val fits = if (crystal.isOnTable || (isHeld && far < tableLarge * 0.75f)) 1f else 0f
        val seated = crystal.seated
        seated.step(fits, 3f, if (isCalm) 1f else 0.85f, dt)
        var isBusy = abs(seated.speed) > 0.004f || abs(seated.at - fits) > 0.002f
        if (!isBusy) seated.at = fits

        val rise = crystal.rise
        val size = crystalSize
        val top = table.top
        val room = table.radius * 1.05f + size * 0.7f
        val over = 1 - smooth(room * 0.5f, room, far)
        if (crystal.isOnTable && crystal.isLanding && far < 0.05f) {
            // Let go over its seat, it drops the last of the way.
            rise.speed -= 16 * dt
            rise.at += rise.speed * dt
            if (rise.at <= top) {
                told += FloorTold.Table(clamp(-rise.speed / 1.4f, 0.55f, 1f))
                if (plan.slabs.isNotEmpty()) playing = FloorPerformance(plan.slabs.size, isCalm)
                rise.rest(top)
                crystal.isLanding = false
            }
            return true
        }
        if (crystal.isOnTable && !crystal.isLanding) {
            rise.at = top
            return isBusy
        }
        val clear = if (isHeld || crystal.isLanding) max(0.05f, size * 0.2f) else 0f
        val aim = (top + clear) * over
        rise.step(aim, 3.8f, if (isCalm) 1f else 0.85f, dt)
        if (abs(rise.speed) > 0.003f || abs(rise.at - aim) > 0.001f) isBusy = true else rise.rest(aim)
        return isBusy
    }

    /** The table comes up as the crystal comes near in a hand, and holds it. */
    private fun stepTable(dt: Float): Boolean {
        val comes = crystal.hold != null && crystal.at.long < tableLarge * 1.1f + free
        val to = if (crystal.isOnTable || comes) 1f else 0f
        welcome.step(to, 2.6f, if (isCalm) 1f else 0.75f, dt)
        val isBusy = abs(welcome.speed) > 0.004f || abs(welcome.at - to) > 0.002f
        if (!isBusy) welcome.rest(to)
        return isBusy
    }

    /** What it goes over, whom it takes along, and whom it shoves aside. */
    private fun meet(was: V2) {
        if (crystal.isOnTable || held != null) {
            under = null
            return
        }
        val points = crystal.speed.long * camera.scale
        val slab = if (crystal.high < 0.06f) slab(crystal.at) else null
        if (slab != null && slab != under) {
            under = slab
            strike(slab, was, clamp(points / 1300, 0.12f, 0.8f))
            told += FloorTold.Joint(clamp(points / 1000, 0.2f, 1f))
        }
        if (points > 12) meetHerd(points)
    }

    // The slabs

    /** The crystal comes on to a slab from here: that tips, and the ones beside it rock. */
    private fun strike(index: Int, from: V2, force: Float) {
        val k = force * if (isCalm) 0.12f else 1f
        val middle = plan.slabs[index].middle
        push(index, from - middle, k * 7)
        rocking[index].down.speed -= 0.5f * k
        for (next in plan.neighbours[index]) push(next, middle - plan.slabs[next].middle, k * 1.2f)
    }
    private fun push(index: Int, way: V2, force: Float) {
        val size = plan.slabs[index].size
        val on = (way / size).clamped(V2(-0.5f, -0.5f), V2(0.5f, 0.5f))
        // A large one is slower to tip.
        rocking[index].across.speed += -on.y / size.y * force
        rocking[index].up.speed += on.x / size.x * force
        rocking[index].isMoving = true
    }

    /** How a slab lies now, in what is drawn (FloorCamera): as it was set, and tipped. */
    fun turnOf(index: Int): Quat {
        val slab = rocking[index]
        val iced = hockey?.iced ?: 0f
        if (iced >= 1) return slab.flat
        if (iced > 0) return slab.lies((slab.tilt + slab.level) * (1 - iced))
        return if (slab.isMoving) slab.lies(slab.tilt + slab.level) else slab.still
    }
    private fun stepSlabs(dt: Float): Boolean {
        var isBusy = false
        for (slab in rocking) {
            if (!slab.isMoving) continue
            val damp = if (isCalm) 1f else 0.22f
            slab.across.step(0f, 2.7f, damp, dt)
            slab.up.step(0f, 2.7f, damp, dt)
            slab.down.step(0f, 6f, 0.8f, dt)
            slab.isMoving = V2(slab.across.speed, slab.up.speed).long > 0.006f || slab.tilt.long > 0.0009f || abs(slab.down.speed) > 0.002f
            if (slab.isMoving) isBusy = true else for (one in arrayOf(slab.across, slab.up, slab.down)) one.rest(0f)
        }
        return isBusy
    }

    // The light

    internal fun stepLight(dt: Float): Boolean {
        if (isCalm) swell = 0f
        val isWide = isLighting || swell > 0
        swell = max(0f, swell - dt)
        val to = if (isWide) 1f else 0f
        lit.step(1f, 0.9f, if (isCalm) 1f else 0.9f, dt)
        wide.step(to, if (isWide) 0.75f else 0.6f, 0.95f, dt)
        var isBusy = swell > 0 || abs(lit.speed) + abs(lit.at - 1) + abs(wide.speed) + abs(wide.at - to) > 0.004f
        if (!isBusy) {
            lit.rest(1f)
            wide.rest(to)
        }

        val slab = if (crystal.isOnTable) null else slab(crystal.at)
        val aim = slab?.let { tones.getOrNull(it) } ?: PLAIN
        if (tone != aim) {
            tone += (aim - tone) * (1 - exp(-dt * 6))
            val left = aim - tone
            if (abs(left.x) + abs(left.y) + abs(left.z) > 0.004f) isBusy = true else tone = aim
        }

        val leans = if (isCalm) V2.ZERO else tip.clamped(V2(-1.2f, -1.2f), V2(1.2f, 1.2f))
        tipped += (leans - tipped) * (1 - exp(-dt * 10))
        val left = (leans - tipped).absolute()
        if (max(left.x, left.y) > 0.004f) isBusy = true else tipped = leans
        return isBusy
    }

    val light: FloorLight
        get() {
            val size = crystalSize
            val all = frame.size.long / whole.scale
            val points = clamp(min(frame.size.x, frame.size.y) * 0.46f, 170f, 360f)
            val far = clamp(reach, 0f, 1f)
            // Low, so that what the crystal does with the sun falls well out over the floor.
            val sun = V3(-0.7596f + tipped.x * 0.2f, 0.5275f - tipped.y * 0.2f, 0.38f).unit
            val lean = tipped * (size * 0.3f)
            return FloorLight(
                isDark, sun,
                lampAt = V3(crystal.at.x + lean.x, -crystal.at.y - lean.y, crystal.high + max(0.42f, size * 0.55f + far * all * 0.1f)),
                lampReach = mix(max(2.3f, points / camera.scale), all, far),
                // Down under the ice it lights nothing.
                lamp = tone * (lamp * (1 - 0.72f * smooth(0f, 0.8f, lifted)) * (1 - (hockey?.isDown ?: 0f))), reach = far, even = evened,
            )
        }

    /** How far the light is a rink's and not the floor's. */
    val evened: Float get() = hockey?.lighted ?: 0f

    /** The light in the glass itself. */
    val glow: V3
        get() {
            val rinks = (hockey?.viewed ?: 0f) * if (isDark) 0.9f else 3f
            return tone * (lamp * (1 + reach * 0.8f + rinks) * (1 - evened * 0.86f) * (if (isDark) 1f else 0.42f) * (1 - smooth(0f, 0.45f, lifted)))
        }

    /** What the crystal does with the sun falls on the floor only while it stands there. */
    val gathers: Float
        get() = if (crystal.high <= -0.03f) 0f else (1 - evened) * (1 - smooth(0.12f, 0.5f, crystal.high / max(0.2f, crystalSize))) * (1 - smooth(0f, 0.25f, lifted))

    companion object {
        private const val TABLE_RADIUS = 0.4f
        private const val RESTS = 0.35f

        /** The light with no puzzle under it. */
        private val PLAIN = V3(1f, 0.93f, 0.8f)

        /** An animal's picture, in places: never so small that it cannot be made out. */
        fun width(scale: Float): Float = max(0.86f, 36 / scale)
    }
}
