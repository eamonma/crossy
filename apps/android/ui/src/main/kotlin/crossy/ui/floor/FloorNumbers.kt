// One frame of the floor as numbers: a page of them that every shader reads (FloorShaders.PAGE), and a row for each
// thing that is there. Filled where the floor moves and read where it is drawn, so one is never written to while it is
// read. No OpenGL here. The twin of the rows in iOS FloorRenderer.

package crossy.ui.floor

import crossy.floor.FloorCamera
import crossy.floor.FloorFurniture
import crossy.floor.FloorHockey
import crossy.floor.FloorLight
import crossy.floor.FloorPlan
import crossy.floor.FloorShapes
import crossy.floor.FloorWorld
import crossy.floor.HockeyFence
import crossy.floor.HockeyRink
import crossy.floor.HockeySide
import crossy.floor.Quat
import crossy.floor.V2
import crossy.floor.V3
import crossy.floor.behind
import crossy.floor.bellPose
import crossy.floor.carriesMallets
import crossy.floor.crystalPose
import crossy.floor.dim
import crossy.floor.domePose
import crossy.floor.footOf
import crossy.floor.frontHalf
import crossy.floor.hand
import crossy.floor.highOf
import crossy.floor.inGlass
import crossy.floor.isFarStoodOn
import crossy.floor.largeOf
import crossy.floor.lying
import crossy.floor.malletPose
import crossy.floor.malletsThere
import crossy.floor.pictured
import crossy.floor.plays
import crossy.floor.presence
import crossy.floor.ringColour
import crossy.floor.ringEven
import crossy.floor.ringLight
import crossy.floor.rink
import crossy.floor.rinkHalf
import crossy.floor.rinkStands
import crossy.floor.turnedBack
import crossy.floor.wallHeights
import crossy.longplayer.Numbers
import crossy.longplayer.Sides
import crossy.longplayer.heldHalf
import crossy.longplayer.sidesOf
import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** Rows of [wide] numbers each. */
internal class FloorPart(val wide: Int) {
    var numbers = FloatArray(wide * 16)
        private set
    var count = 0
        private set
    private var at = 0

    fun clear() {
        count = 0
        at = 0
    }
    fun begin() {
        count++
        if (count * wide > numbers.size) numbers = numbers.copyOf(numbers.size * 2)
    }
    fun put(a: Float, b: Float, c: Float, d: Float) {
        numbers[at++] = a
        numbers[at++] = b
        numbers[at++] = c
        numbers[at++] = d
    }
    fun put(v: V3, w: Float) = put(v.x, v.y, v.z, w)
    fun put(q: Quat) = put(q.x, q.y, q.z, q.w)
    fun row(i: Int): FloatArray = numbers.copyOfRange(i * wide, (i + 1) * wide)
}

internal class FloorNumbers {
    val page = FloatArray(PAGE)

    /** The same for the puzzle in the hand by itself, square on and evenly lit, for the crystal to look at. */
    val board = FloatArray(PAGE)

    val shades = FloorPart(8)
    val slabs = FloorPart(28)
    val held = FloorPart(28)
    val solids = FloorPart(16)
    val thrown = FloorPart(12)
    val figures = FloorPart(20)
    val inFront = FloorPart(20)

    // Air hockey's: the wall, its posts and the two mallets, which are solids; what those keep from what they stand on; and how
    // high the wall is all round, with what stands in its gaps.
    val rink = FloorPart(16)
    val onIce = FloorPart(8)
    val high = FloatArray(HockeyFence.CELLS)
    val gaps = FloatArray(HockeyFence.CELLS)
    var hasWall = false
        private set
    var hasGaps = false
        private set
    var posts = 0
        private set
    var hasFar = false
        private set
    var hasNear = false
        private set

    /** An animal is on the far mallet, which has no knob then. */
    var isFlat = false
        private set

    /** The ice is up. */
    var isIced = false
        private set
    val isVeiled: Boolean get() = page[GOAL + 3] > 0

    /** The light is a rink's, or on its way to that. */
    val isEven: Boolean get() = page[LOW + 2] > 0

    /** The sun, for the light the crystal gathers. */
    var sun = V3.ZERO
        private set
    var isDark = false
        private set
    val isUp: Boolean get() = held.count > 0

    /** The back of the puzzle in the hand is to the reader: how it is lit, and which it is, or null for the clay alone. */
    var isOver = false
        private set
    var back: Int? = null
        private set
    val backLight = FloatArray(FloorBackLight.NUMBERS)

    /** How many chairs there are, and whether the bell is there with its foot, its dome and its button. */
    var chairs = 0
        private set
    var hasBell = false
        private set

    /** Some of the slabs are only partly there, and what is under them is seen through them. */
    var fades = false
        private set

    private val all = arrayOf(shades, slabs, held, solids, thrown, figures, inFront, rink, onIce)

    /** The table and its chairs, kept from frame to frame for as long as they stand where they did. */
    private var stands: FloorFurniture? = null
    private var standFor: List<FloorChair>? = null
    private var standAt = 0f
    private fun furniture(radius: Float, chairs: List<FloorChair>): FloorFurniture {
        stands?.let { if (standFor === chairs && standAt == radius) return it }
        standFor = chairs
        standAt = radius
        return FloorFurniture(radius, chairs.take(CHAIRS).map { it.turn }).also { stands = it }
    }

    /** [back]: which back the puzzle in the hand has (FloorShelf), and how far that has come up on its clay. [kinds]: the animals whose pictures have come, and the layer each is in. [layers]: how many puzzles the chip has
     *  room for. Where there are more the first solved are white. */
    fun fill(
        world: FloorWorld, look: FloorLook, puzzles: List<FloorPuzzle?>, chairs: List<FloorChair>, kinds: Map<String, Int>,
        layers: Int = LAYERS, back: Int? = null, backThere: Float = 1f,
    ) {
        for (i in all.indices) all[i].clear()
        val light = world.light
        sun = light.sun
        isDark = look.isDark
        fillPage(world, light, look, chairs, kinds)
        fillSlabs(world, look, puzzles, blankBelow(puzzles.size, layers))
        val furniture = furniture(world.table.radius, chairs)
        fillSolids(world, look, chairs, furniture)
        fillRink(world, look, chairs)
        fillFigures(world, look, light, kinds, furniture)
        if (!isUp) return
        val held = world.held!!
        isOver = held.isOver
        this.back = back
        if (isOver) FloorBackLight.fill(backLight, world.crystalPose.turn, look.isDark, backHalf(world).let { V2(it.wide.toFloat(), it.tall.toFloat()) }, if (back == null) 0f else backThere)
        else fillBoard(light, look)
    }

    // The page

    private var at = 0
    private fun put(a: Float, b: Float, c: Float, d: Float) {
        page[at++] = a
        page[at++] = b
        page[at++] = c
        page[at++] = d
    }
    private fun put(v: V3, w: Float = 0f) = put(v.x, v.y, v.z, w)

    private fun fillPage(world: FloorWorld, light: FloorLight, look: FloorLook, chairs: List<FloorChair>, kinds: Map<String, Int>) {
        val camera = world.camera
        val frame = world.frame
        val size = frame.size
        val table = world.table
        val eye = camera.eye(frame)
        val mid = camera.see(V3.ZERO, frame).at
        camera.matrix(frame).copyInto(page)
        at = 16
        // How far a thing one across is when it is one point large.
        put(eye, (eye - V3(camera.at.x, -camera.at.y, 0f)).long * camera.scale)
        put(FloorCamera.RIGHT)
        put(FloorCamera.UP)
        put(FloorCamera.NEAR)
        put(size.x, size.y, mid.x, mid.y)
        put(light.sun, if (look.isDark) 1f else 0f)
        put(light.sunColour)
        put(light.sky, light.shine)
        put(light.earth)
        put(light.lampAt, light.lampReach)
        put(light.lampColour)
        // Down in the ice it keeps the sun from nothing.
        val high = table.top - table.sunk
        put(0f, 0f, high * 0.96f, if (high > 0.03f) table.radius * 0.97f else 0f)
        val pose = world.crystalPose
        put(pose.at, pose.size)
        put(world.glow, world.gathers)
        put(pose.turn.x, pose.turn.y, pose.turn.z, pose.turn.w)
        val isOver = world.held?.isOver == true
        val shows = if (isOver) backHalf(world).let { max(it.wide, it.tall) }.toFloat() / FloorBackLight.SHARE else 1f
        holds = at
        put(world.inGlass, if (isOver) -1f else 1f, world.dim, shows)
        val front = world.inHand.half / world.frontHalf
        val picture = world.playing?.picture ?: 0f
        val star = if (picture > 0) star(world, kinds) else null
        if (star != null) {
            val (where, wide) = world.pictured
            put(where.x / size.x * 2 - 1, 1 - where.y / size.y * 2, wide / size.x, wide / size.y)
            put(picture, star.toFloat(), front, 0f)
        } else {
            put(0f, 0f, 1f, 1f)
            put(0f, 0f, front, 0f)
        }
        for (colour in arrayOf(look.ground, look.far, look.shade, look.paper, look.block, look.clay, look.notch, look.seat)) put(colour)
        for (colour in look.people) put(colour)
        for (i in 0 until CHAIRS) {
            val chair = chairs.getOrNull(i)
            // `turn` goes the way the floor's y does, toward the reader.
            if (chair == null) put(V3.ZERO) else put(cos(chair.turn), -sin(chair.turn), 0f, 0f)
        }
        for (i in 0 until CHAIRS) put(chairs.getOrNull(i)?.let { colourOf(it, look) } ?: V3.ZERO)
        put(min(CHAIRS, chairs.size).toFloat(), 0f, 0f, 0f)
        putRink(world, look, chairs)
        check(at == PAGE)
    }
    private fun putRink(world: FloorWorld, look: FloorLook, chairs: List<FloorChair>) {
        val now = world.hockey
        if (now == null) {
            put(V3.ZERO)
            put(V3.ZERO)
            put(V3.ZERO)
            put(0f, UNDER, 0f, 0f)
        } else {
            put(now.half.x, now.half.y, (HockeyRink.CORNER / HockeyRink.PER_PLACE).toFloat(), now.iced)
            put((now.match.rink.mouth / HockeyRink.PER_PLACE).toFloat() / 2, FloorHockey.WALL_HIGH * now.walled, FloorHockey.POCKET, now.veil)
            val lit = now.lit
            if (lit == null) put(V3.ZERO)
            else put(if (lit == HockeySide.FAR) rim(HockeySide.NEAR, look, chairs) else GOLD, (now.litMuch * 1.6f).coerceIn(0f, 1f) * if (lit == HockeySide.FAR) 1 else -1)
            put(0.2f, UNDER, now.iced, world.evened)
        }
        val stands = world.rinkStands
        put(stands.middle.x, -stands.middle.y, stands.size.x, stands.size.y)
    }

    /** The colour on a mallet's rim: the reader's own, and nobody's at the far end, as no animal wears anybody's. */
    private fun rim(side: HockeySide, look: FloorLook, chairs: List<FloorChair>): V3 {
        if (side == HockeySide.FAR) return if (look.isDark) V3(0.95f, 0.89f, 0.78f) else V3(0.17f, 0.165f, 0.18f)
        // The reader's chair is at the foot of the table.
        val own = chairs.minByOrNull { abs((it.turn - PI.toFloat() / 2).IEEErem(2 * PI.toFloat())) }
        return own?.let { colourOf(it, look) } ?: look.people[0]
    }

    private var holds = 0

    /** The crystal as it is with nothing in it. For the tests, which see by that where a puzzle is. */
    internal fun emptyHand() {
        page[holds] = 0f
        held.clear()
    }

    private fun fillBoard(light: FloorLight, look: FloorLook) {
        page.copyInto(board)
        BOARD_VIEW.copyInto(board)
        fun set(row: Int, v: V3, w: Float) {
            board[row * 4] = v.x
            board[row * 4 + 1] = v.y
            board[row * 4 + 2] = v.z
            board[row * 4 + 3] = w
        }
        set(4, V3(0f, 0f, 30f), BOARD_FOCAL)
        set(9, V3(-0.4f, 0.5f, 0.9f).unit, page[9 * 4 + 3])
        if (look.isDark) {
            set(10, V3(0.75f, 0.8f, 0.95f), 0f)
            set(11, V3(0.5f, 0.54f, 0.66f), 0.7f)
        } else {
            set(10, light.sunColour, 0f)
            set(11, light.sky, light.shine)
        }
        set(13, V3(0f, 0f, 1000f), 1f)
        set(14, V3.ZERO, 0f)
        // Nothing stands between it and the light, and nothing is before it.
        board[15 * 4 + 3] = 0f
        board[17 * 4 + 3] = 0f
        board[19 * 4 + 2] = 0f
        board[21 * 4] = 0f
    }

    // What lies on the floor

    private fun fillSlabs(world: FloorWorld, look: FloorLook, puzzles: List<FloorPuzzle?>, blanks: Int) {
        val plays = world.playing
        val own = if (look.isDark) 0.86f else 0.8f
        var first = 0
        fades = false
        // Close up on the rink there are puzzles far out of view.
        val sees = if (world.hockey?.isUp == true) world.frame.size / 2f / world.camera.scale * 1.12f else null
        for (i in world.plan.slabs.indices) {
            val slab = world.plan.slabs[i]
            val puzzle = puzzles.getOrNull(i)
            val layer = if (puzzle == null || i < blanks) -1f else (i - blanks).toFloat()
            val count = (puzzle?.order?.size ?: 0).toFloat()
            fun squares(part: FloorPart, there: Float, light: Float = 1f, even: Float = 0f) {
                part.put(first.toFloat(), (puzzle?.stone?.cols ?: 0).toFloat(), (puzzle?.stone?.rows ?: 0).toFloat(), there)
                part.put(light, even, 0f, 0f)
            }
            val here = world.here[i]
            val held = world.held
            if (held != null && held.slab == i) {
                // In the crystal, square on for that to look at.
                this.held.begin()
                this.held.put(0f, 0f, 0f, world.painted[i])
                if (held.isOver) this.held.put(0f, 1f, 0f, 0f) else this.held.put(Quat.NONE)
                this.held.put(slab.size.x, slab.size.y, layer, 1f)
                this.held.put(1 / max(slab.size.x, slab.size.y), held.along, held.settled, count)
                this.held.put(world.behind, 0f)
                squares(this.held, 1f)
                // And on the crystal's foot, until that has it to itself.
                val lies = world.lying(i)
                val dark = (if (look.isDark) 0.7f else 0.42f) * lies.shade
                if (dark > 0) {
                    shades.begin()
                    shades.put(slab.middle.x + 0.02f, -slab.middle.y - 0.035f, -0.074f, -world.rocking[i].turn)
                    // Soft at first, as what throws it is still high.
                    shades.put(slab.size.x, slab.size.y, 0.045f + 0.2f * (1 - lies.shade), dark)
                }
                val there = 1 - ((held.up - 0.35f) / 0.15f).coerceIn(0f, 1f)
                if (there > 0) {
                    slabs.begin()
                    slabs.put(lies.at, world.painted[i])
                    slabs.put(lies.turn)
                    slabs.put(slab.size.x, slab.size.y, layer, own)
                    slabs.put(lies.size, held.along, held.settled, count)
                    slabs.put(0f, 0f, 0f, 1f)
                    squares(slabs, there, world.ringLight(i), world.ringEven(i))
                    if (there < 1) fades = true
                }
            } else if (here > 0.01f && (sees == null || isIn(sees, slab, world))) {
                val rocking = world.rocking[i]
                val playing = world.plays(i)
                val up = world.highOf(i) + (playing?.up ?: 0f)
                var turn = world.turnOf(i)
                if (playing != null && playing.turn != 0f) turn *= Quat.round(playing.turn, V3(0f, 1f, 0f))
                val x = slab.middle.x
                val y = -slab.middle.y
                shades.begin()
                shades.put(x + 0.02f, y - 0.035f, -0.074f, -rocking.turn)
                shades.put(slab.size.x, slab.size.y, 0.045f, (if (look.isDark) 0.7f else 0.42f) * max(0f, 1 - max(0f, up) * 1.6f) * here)
                slabs.begin()
                slabs.put(x, y, up, world.painted[i])
                slabs.put(turn)
                // Every board keeps its colour away from the light, a little under the glaze, and one of the month all of it.
                val keeps = own + (1 - own) * world.ringColour(i)
                slabs.put(slab.size.x, slab.size.y, layer, if (plays == null || plays.isStopped) keeps else 1f)
                slabs.put(world.largeOf(i), playing?.along ?: 1f, playing?.settled ?: 1f, count)
                slabs.put(0f, 0f, 0f, 1f)
                squares(slabs, here, world.ringLight(i), world.ringEven(i))
                if (here < 1) fades = true
            }
            first += puzzle?.squares?.size ?: 0
        }
        shades.begin()
        shades.put(0f, 0f, -0.073f, 0f)
        shades.put(world.table.radius * 1.5f, 0f, 0.08f, (if (look.isDark) 0.6f else 0.3f) * (1 - (world.hockey?.iced ?: 0f)))
        hasBell = world.bell.here > 0.01f
        if (!hasBell) return
        // What the bell keeps from the ground: away from the sun a little, and close all round.
        val bell = world.bellPose
        for ((by, soft, dark, wide) in BELL_SHADES) {
            shades.begin()
            shades.put(bell.at.x + by * bell.size, bell.at.y - by * 0.7f * bell.size, -0.073f, 0f)
            shades.put(wide * bell.size, 0f, soft * bell.size, (if (look.isDark) dark * 1.5f else dark) * world.bell.here)
        }
    }

    private fun isIn(sees: V2, slab: FloorPlan.Slab, world: FloorWorld): Boolean =
        abs(slab.middle.x - world.camera.at.x) - slab.size.x / 2 <= sees.x && abs(slab.middle.y - world.camera.at.y) - slab.size.y / 2 <= sees.y

    private fun fillSolids(world: FloorWorld, look: FloorLook, all: List<FloorChair>, furniture: FloorFurniture) {
        val table = world.table
        val iced = world.hockey?.iced ?: 0f
        solids.begin()
        solids.put(0f, 0f, -table.sunk, table.radius)
        // It is seen to turn, by its ribs and its dimple.
        solids.put(Quat.round(-world.turning.turn, V3(0f, 0f, 1f)))
        // And how much of the stop is there, that today is marked with while it is turned back.
        solids.put(look.white, TABLE + (world.turnedBack * 6 - 0.4f).coerceIn(0f, 1f))
        solids.put(look.white, 0f)
        chairs = furniture.chairs.size
        for ((i, stands) in furniture.chairs.withIndex()) {
            val colour = colourOf(all[i], look)
            solids.begin()
            // `turn` goes the way the floor's y does, toward the reader.
            solids.put(stands.at.x, -stands.at.y, -stands.size * 0.85f * iced, stands.size)
            solids.put(Quat.round(atan2(-cos(stands.turn), -sin(stands.turn)) + PI.toFloat(), V3(0f, 0f, 1f)))
            // One kept for somebody who has not come is of glass.
            solids.put(colour, if (all[i].isAsked) KEPT else 0f)
            solids.put(colour * 0.86f, 0f)
        }
        if (!hasBell) return
        val foot = world.bellPose
        val dome = world.domePose
        val goes = dome.turn.act(V3(0f, 0f, -FloorShapes.BUTTON_GOES * world.bell.down * dome.size))
        for ((at, turn) in arrayOf(foot.at to foot.turn, dome.at to dome.turn, dome.at + goes to dome.turn)) {
            solids.begin()
            solids.put(at, foot.size)
            solids.put(turn)
            solids.put(look.white, BELL)
            // Its brass, and whether there is sound, which the mark on its foot says.
            solids.put(look.brass, if (world.bell.isOn) 1f else 0f)
        }
    }

    /** The wall and all that goes with it, as much of them as there is. */
    private fun fillRink(world: FloorWorld, look: FloorLook, chairs: List<FloorChair>) {
        val now = world.hockey
        isIced = now != null
        isFlat = world.isFarStoodOn
        posts = 0
        fun one(at: V3, size: Float, colour: V3, what: Float, inner: V3, more: Float) {
            rink.begin()
            rink.put(at, size)
            rink.put(Quat.NONE)
            rink.put(colour, what)
            rink.put(inner, more)
        }
        hasWall = world.wallHeights(high, gaps)
        hasGaps = hasWall && gaps.any { it > 0.002f }
        if (hasWall) one(V3.ZERO, FloorHockey.WALL_HIGH, look.white, 0f, look.white, -1f)
        val up = now?.walled ?: 0f
        if (up > 0) {
            val stands = world.rinkStands
            val half = world.rinkHalf
            val mouth = (world.rink.mouth / HockeyRink.PER_PLACE).toFloat() / 2
            val size = (stands.size.x + stands.size.y) / 2
            for (x in -1..1 step 2) for (y in -1..1 step 2) {
                posts++
                one(
                    V3(stands.middle.x + x * (mouth + 0.026f) * stands.size.x, -stands.middle.y + y * (half.y + 0.05f) * stands.size.y, -(1 - up) * 0.18f * size),
                    0.056f * min(1f, up * 5) * size, look.white, BELL, look.brass, 0f,
                )
            }
        }
        hasFar = mallet(HockeySide.FAR, world, look, chairs, ::one)
        hasNear = mallet(HockeySide.NEAR, world, look, chairs, ::one)
    }
    private fun mallet(side: HockeySide, world: FloorWorld, look: FloorLook, chairs: List<FloorChair>, one: (V3, Float, V3, Float, V3, Float) -> Unit): Boolean {
        val pose = world.malletPose(side) ?: return false
        // By night the floor's light is all by the table, and what stands to be taken is of a lighter clay for that.
        val light = if (look.isDark) 1.42f + (1 - 1.42f) * (world.hockey?.lighted ?: 0f) else 1f
        one(pose.at, pose.size, look.white * light, 0f, rim(side, look, chairs) * light, 0f)
        // What it keeps from what it stands on, less the higher it is over that.
        val up = max(0f, pose.at.z - FloorHockey.ICE)
        val dark = max(0f, 1 - up / pose.size) * world.malletsThere
        if (dark <= 0.01f) return true
        val on = if (world.hockey != null) FloorHockey.ICE else if (pose.at.z > -0.03f) 0f else -FloorShapes.THICK
        fun shade(by: Float, soft: Float, much: Float) {
            onIce.begin()
            onIce.put(pose.at.x + by * pose.size, pose.at.y - by * 0.8f * pose.size, on + 0.003f, 0f)
            onIce.put(pose.size * 2.02f, 0f, soft * pose.size, much * dark)
        }
        shade(0.05f, 0.18f, 0.36f)
        shade(0.24f, 0.36f, if (look.isDark) 0.16f else 0.26f)
        return true
    }

    private fun colourOf(chair: FloorChair, look: FloorLook): V3 = look.people[min(chair.slot, look.people.size - 1)]

    // The animals

    /** Which of them are there to be seen, for as long as they are being drawn. */
    private val seen = ArrayList<Int>()
    private fun fillFigures(world: FloorWorld, look: FloorLook, light: FloorLight, kinds: Map<String, Int>, furniture: FloorFurniture) {
        val isUp = (world.held?.up ?: 0f) > UP
        seen.clear()
        for (i in world.herd.indices) if (world.presence(i) > 0.02f) seen += i
        // The far ones first, so that a near one is drawn over them.
        if (seen.size > 1) seen.sortBy { world.footOf(it).y }
        for (k in seen.indices) {
            val i = seen[k]
            val animal = world.herd[i]
            val layer = kinds[animal.kind] ?: continue
            if (world.hockey?.kind == animal.kind) {
                // On its mallet, over all of the table's, and under a glass that is nearer.
                figure(inFront, world, i, layer.toFloat(), light, look, furniture, before = 0.1f)
                continue
            }
            if (world.carriesMallets(i)) {
                // What it carries is before it.
                figure(figures, world, i, layer.toFloat(), light, look, furniture, before = 0f)
                continue
            }
            // Only on the floor, where nothing of the table's is before it.
            val isBefore = world.rider == i || (!isUp && world.crystal.high < 0.06f && world.footOf(i).y > world.crystal.at.y)
            figure(if (isBefore) inFront else figures, world, i, layer.toFloat(), light, look, furniture)
        }
    }

    private fun star(world: FloorWorld, kinds: Map<String, Int>): Int? {
        val here = world.herd.map { it.kind }.filter { it in kinds }
        return kinds[PLAIN.firstOrNull { it in here } ?: here.minOrNull()]
    }

    private fun figure(to: FloorPart, world: FloorWorld, index: Int, layer: Float, light: FloorLight, look: FloorLook, furniture: FloorFurniture, before: Float? = null) {
        val animal = world.herd[index]
        val plan = world.footOf(index)
        val foot = V3(plan.x, -plan.y, plan.z)
        val wide = FloorWorld.width(world.camera.scale)
        val there = world.presence(index)

        if (plan.z < 0.6f) {
            val stands = V3(foot.x, foot.y, 0.006f)
            val from = light.lampAt - stands
            // By day the lamp's is a second, fainter one, and only close by.
            val k = (1.25f - from.long / light.lampReach * if (look.isDark) 0.62f else 1.1f).coerceIn(0f, 1f)
            val fades = there * (1 - min(0.5f, plan.z))
            shadow(stands, layer, from, k * (if (look.isDark) 0.88f else 0.2f) * (1 - world.evened), 1 + 0.5f * wide / max(0.2f, light.lampAt.z), wide * if (world.hockey != null) 1.1f else if (look.isDark) 4.2f else 2.4f, wide, plan.z, fades)
            if (!look.isDark) shadow(stands, layer, light.sun, min(1f, light.sun.z * 3) * 0.44f, 1.06f, wide * 1.9f, wide, plan.z, fades)
        }

        // Lit as what it stands on is.
        val faces = ((0.55f * light.sun.z + 0.45f * FloorCamera.NEAR.dot(light.sun) + 0.25f) / 1.25f).coerceIn(0f, 1f)
        val lamp = light.lampAt - (foot + V3(0f, 0f, wide * 0.4f))
        val d = lamp.long / light.lampReach
        val k = 1 / (1 + 5.5f * d * d) * ((2.1f - d) / 1.6f).coerceIn(0f, 1f)
        val tint = light.sunColour * faces + light.sky + light.lampColour * (k * 0.95f)
        // As much light as the puzzle it stands on has.
        val on = if (world.rider == index) -1 else world.plan.at(animal.at)
        val left = 1 - world.dim
        val dim = sqrt(if (on < 0) left else min(1f, left * world.ringLight(on)))
        fun rooted(v: Float) = sqrt(v.coerceIn(0f, 1.12f)) * dim
        val side = V2(lamp.dot(FloorCamera.RIGHT), lamp.dot(FloorCamera.UP))
        val near = side / max(0.3f, side.long) * k
        val c = cos(animal.lean)
        val s = sin(animal.lean)
        val grows = wide * (0.6f + 0.4f * animal.here)
        to.begin()
        to.put(foot, layer)
        to.put((FloorCamera.RIGHT * c - FloorCamera.UP * s) * (grows * (1 + animal.squash * 0.5f)), min(1f, animal.here * 1.3f) * there / animal.here)
        to.put(FloorCamera.RIGHT * s + FloorCamera.UP * c, grows * (1 - animal.squash.coerceIn(-0.3f, 0.3f)))
        to.put(rooted(tint.x), rooted(tint.y), rooted(tint.z), 0f)
        // Its picture goes down from the top, and the lamp's way up the screen.
        // It is over all of the table and its chairs, or under all of them.
        to.put(near.x, -near.y, before ?: if (furniture.isBehind(animal.at, wide)) 0.035f else max(grows * 0.5f, world.table.radius * 0.9f), 0f)
    }

    private fun shadow(stands: V3, layer: Float, from: V3, dark: Float, spread: Float, most: Float, wide: Float, high: Float, fades: Float) {
        if (from.z <= 0.02f || dark <= 0.02f) return
        val flat = V2(from.x, from.y)
        val along = flat.long
        if (along <= 1e-3f) return
        val way = flat / along * -min(most, along / from.z * wide * 0.6554f * 0.8f)
        val across = V2(-way.y, way.x) / way.long * wide * if (way.y > 0) -1f else 1f
        thrown.begin()
        thrown.put(stands.x - flat.x / along * high * 0.6f, stands.y - flat.y / along * high * 0.6f, stands.z, layer)
        thrown.put(way.x, way.y, 0f, spread)
        thrown.put(across.x, across.y, 0f, dark * fades)
    }

    companion object {
        /** Numbers in the page: a matrix, sixty-four rows of four, and air hockey's five. */
        private const val FLOOR = 16 + 4 * (26 + 13 + 12 + 12 + 1)
        const val PAGE = FLOOR + 4 * 5
        private const val GOAL = FLOOR + 4

        /** Where the height is from which a rink's wall is drawn: the ground, and once the glass is there the ice. */
        const val LOW = FLOOR + 4 * 3 + 1
        private const val UNDER = -0.074f

        /** The light in the reader's own goal. */
        private val GOLD = V3(1f, 0.9f, 0.72f)
        const val CHAIRS = 12

        /** Puzzles with colours of their own, where the chip has room for as many. Some have it for 256. */
        const val LAYERS = 2048

        /** How many of the first solved have none. */
        fun blankBelow(count: Int, layers: Int): Int = max(0, count - layers)

        /** What a solid is, as its shader is told: a chair is nothing, and one that is kept for somebody is of glass. */
        private const val TABLE = 1f
        private const val BELL = 3f
        private const val KEPT = 4f

        /** How far each of the bell's shades is moved, how soft it is, how dark, and how wide, in the foot's radii. */
        private val BELL_SHADES = arrayOf(floatArrayOf(0.05f, 0.14f, 0.34f, 2.04f), floatArrayOf(0.3f, 0.3f, 0.26f, 1.7f))

        /** Half the sides of the back of the puzzle in the hand, in the crystal's radii. At rest it is as large on the screen as
         *  the front is there, through the glass, and it comes to that as it turns. */
        fun backHalf(world: FloorWorld): Sides {
            val held = world.held ?: return Sides(0.0, 0.0)
            val stone = world.plan.stones[held.slab]
            return heldHalf(sidesOf(stone.rows, stone.cols), (world.frame.focal / world.hand.radius).toDouble(), held.turn.toDouble())
        }

        /** From here up a puzzle is in the crystal, and not in its place. */
        private const val UP = 0.02f

        private const val BOARD_FOCAL = 30 / 0.95f

        /** From 30 over it, square on, with a hair of its edge cut off. */
        val BOARD_VIEW = floatArrayOf(
            2 * BOARD_FOCAL, 0f, 0f, 0f, 0f, 2 * BOARD_FOCAL, 0f, 0f, 0f, 0f, -3f, -1f, 0f, 0f, 10f, 30f,
        )

        /** Animals plain enough to be made out in a few hundred squares, for the picture they all make. */
        private val PLAIN = listOf(
            "proofreader", "second-wind", "sprinter", "ice-breaker", "slow-cooker", "all-hands", "can-opener", "saboteur", "safecracker",
            "house-sitter", "potluck", "closer",
        )
    }
}
