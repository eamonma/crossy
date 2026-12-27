// Stepping back from the board (PROTOCOL.md section 12g for the colours). The board gets smaller where it is and
// everyone in the room stands round it, each in their colour. Nothing else in the room moves: the clue, your square
// and the keys stay where they are, so the next letter goes where you can see.
//
// There by the faces in the bar, or a pinch past the whole board. Back by either of those, the system's back, a press
// on the board or beside everybody, or anything that acts on the puzzle. The twin of
// apps/web/src/around/useStepBack.tsx. The motion is AroundMotion's; this runs its clock and says who.
//
// The room reads isOpen, isShown and picked. Only layers and draws read motion and light, which change a frame at a
// time, so nothing in the room is composed again for them.

package crossy.ui.around

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.design.Ground
import crossy.design.RGBColor
import crossy.ui.GridGround

/** Somebody, or a free colour, round the board. */
internal data class AroundOne(val id: String, val stands: Stands) {
    /** [out] is how far out from the board's edge the middle of a place is, in places. */
    enum class Stands(val out: Float) { Here(0.68f), Away(0.8f), Watching(0.68f), Free(0.5f) }

    companion object {
        /** A free colour's own place: the ids of people are never this. */
        fun free(index: Int): AroundOne = AroundOne("free $index", Stands.Free)
    }
}

@Stable
internal class AroundModel(private val clock: () -> Double = { System.nanoTime() / 1e9 }) {
    var isOpen by mutableStateOf(false)
        private set

    /** Longer than [isOpen]: until the board is back at its size. */
    var isShown by mutableStateOf(false)
        private set

    /** Whose place is pressed. */
    var picked by mutableStateOf<String?>(null)
        private set

    /** Everybody round the board, and the free colours once they are out. */
    var standing by mutableStateOf<List<AroundOne>>(emptyList())
        private set

    /** Something moves: whoever draws the room ticks while it does. */
    var isMoving by mutableStateOf(false)
        private set

    /** The room opened stepped back for a look round, which ends by itself. */
    var isLooking by mutableStateOf(false)
        private set

    private var frame by mutableIntStateOf(0)
    private val moving = AroundMotion()
    private val lighting = AroundLight()
    val motion: AroundMotion get() = moving.also { frame }
    val light: AroundLight get() = lighting.also { frame }

    private var room by mutableStateOf<AroundBack?>(null)

    /** How the board stands stepped back; null where there is too little room, or too many people. */
    var back: AroundBack?
        get() = room
        set(value) {
            room = value
            if (value == null && isShown) drop()
        }

    /** The board and the room round it have been measured, so that no [back] means no room. */
    var isMeasured by mutableStateOf(false)
        private set

    var reduceMotion = false

    /** The board has settled away from a person's own press or pinch. */
    var onSettledAway: () -> Unit = {}

    /** Before stepping back: write down what is half typed. */
    var leave: () -> Unit = {}

    /** The next arrival away is to be felt. */
    private var isFelt = false

    val people: List<AroundOne> get() = standing.filter { it.stands != AroundOne.Stands.Free }
    val canStep: Boolean get() = back != null && people.size > 1

    // MARK: Who stands there

    fun measure(back: AroundBack?, people: List<AroundOne>, free: Int) {
        if (back != this.back) this.back = back
        isMeasured = true
        stand(people, free)
    }

    fun stand(people: List<AroundOne>, free: Int) {
        val at = AroundPlaces.places(people.map { it.id })
        val places = List(free, AroundOne::free)
        val next = people + places
        if (next != standing) standing = next
        moving.stand(at + places.map { it.id }.zip(AroundPlaces.gaps(free, between = at.values.toList())))
        if (picked != null && people.none { it.id == picked }) picked = null
        if (isShown && !canStep) drop()
        if (isShown) run()
    }

    // MARK: There and back

    /** The faces in the bar. */
    fun toggle() = if (isOpen) close() else step()

    /** Step back. A room does by itself as it opens (not [felt]), and that is not a person's own. */
    fun step(felt: Boolean = true) {
        isLooking = false
        if (!canStep || isOpen) return
        leave()
        isFelt = felt
        isShown = true
        isOpen = true
        moving.go(toBoard = false, still = reduceMotion, now = clock())
        run()
    }

    /** Back at the board. Whatever acts on the puzzle does this. */
    fun close() {
        if (!isOpen) return
        isLooking = false
        picked = null
        isOpen = false
        moving.go(toBoard = true, still = reduceMotion, now = clock())
        run()
    }

    /** The board as it was, at once: a finish is a finish on that board. */
    fun drop() {
        isLooking = false
        isMoving = false
        isOpen = false
        isShown = false
        picked = null
        moving.stop()
        lighting.stop()
        frame += 1
    }

    /** How a room opens: a look round, or until whoever started it does something. */
    fun open(how: AroundOpening) {
        if (how != AroundOpening.LOOK && how != AroundOpening.WAIT) return
        step(felt = false)
        isLooking = how == AroundOpening.LOOK && isOpen
    }

    // MARK: A press on somebody

    fun pick(id: String?) {
        isLooking = false
        if (isOpen) picked = if (picked == id) null else id
    }

    /** One person's squares, lit on the board. Null puts everyone else's back. */
    fun lit(lit: AroundLit?) {
        lighting.show(lit)
        run()
    }

    // MARK: A pinch over the board

    /** Whether a pinch that begins now is this view's. Larger is a zoom at the board, and a board zoomed in stops at
     *  its whole self first; on its way it can be taken either way. */
    fun takesPinch(smaller: Boolean, fromWholeBoard: Boolean): Boolean = when {
        !canStep -> false
        isShown -> if (moving.isAway) !smaller else true
        else -> smaller && fromWholeBoard
    }

    fun hold(ratio: Double) {
        isLooking = false
        if (!isShown) {
            leave()
            isShown = true
        }
        isFelt = false
        moving.hold(ratio, clock())
        run()
    }

    fun pinch(scale: Double) {
        turn(moving.pinch(scale, clock()))
        frame += 1
    }

    /** The fingers are up. */
    fun release() {
        if (!moving.isHeld) return
        val isBack = moving.release(clock())
        turn(isBack)
        isFelt = isBack
        moving.go(toBoard = !isBack, still = reduceMotion, now = clock())
        run()
    }

    private fun turn(isBack: Boolean) {
        if (isBack == isOpen) return
        isOpen = isBack
        if (!isBack) picked = null
    }

    // MARK: The system's back gesture

    /** The gesture is [progress] of its way. It ends in [close], or in [stand] where it is let go of. */
    fun lean(progress: Float) {
        if (!isOpen || reduceMotion) return
        isLooking = false
        moving.lean(progress.toDouble())
        frame += 1
    }

    fun stand() {
        if (!isOpen || reduceMotion) return
        isFelt = false
        moving.go(toBoard = false, still = false, now = clock())
        run()
    }

    // MARK: The clock

    private fun run() {
        isMoving = true
        frame += 1
    }

    /** One frame. False once nothing moves. */
    fun tick(): Boolean {
        val now = clock()
        val moves = moving.step(now)
        val fades = lighting.step(now)
        frame += 1
        if (moving.isAway && isFelt) {
            isFelt = false
            onSettledAway()
        }
        if (moving.isAtBoard && !isOpen && isShown) isShown = false
        isMoving = moves || fades
        return isMoving
    }
}

// MARK: How a room opens

/** A room with company opens stepped back, once: for as long as a look round takes, and for whoever has just started
 *  the puzzle, until their first press or letter. Never a finished one (apps/web/src/LiveApp.tsx, `opens`). */
internal enum class AroundOpening {
    LOOK, WAIT, NEVER,

    /** The room has not said who is here, or something stands over the board: ask again. */
    NOT_YET;

    companion object {
        const val LOOK_MS = 1_800L

        fun of(
            isLive: Boolean, isClear: Boolean, isOver: Boolean, canStep: Boolean, hasLooked: Boolean, isHost: Boolean,
            hasStarted: Boolean, isAllowed: Boolean,
        ): AroundOpening = when {
            isOver -> NEVER
            !isLive || !isClear -> NOT_YET
            !isAllowed || !canStep || hasLooked -> NEVER
            isHost && !hasStarted -> WAIT
            else -> LOOK
        }
    }
}

/** Which rooms this phone has looked round already since the app was opened. Coming back to a room is not arriving,
 *  so it does not play again. */
internal object AroundLooked {
    private val rooms = HashSet<String>()
    fun has(room: String): Boolean = room in rooms
    fun set(room: String) {
        rooms += room
    }
}

// MARK: One person's squares

/** The squares somebody filled and the one their cursor is on, in their colour. */
data class AroundLit(val userId: String, val cells: Set<Int>, val fill: RGBColor, val ink: RGBColor) {
    /** A wash under the room's ink by day. The night's colours are light, so by night it is near solid under a dark ink. */
    constructor(userId: String, cells: Set<Int>, color: RGBColor, ground: GridGround) : this(
        userId, cells,
        fill = ground.board.cell.mixed(color, if (ground.isDark) 0.88 else 0.62),
        ink = if (ground.isDark) Ground.studio.ink else ground.tokens.ink,
    )
}

/** How far that light has come up: their colour over their squares, and everything else stepping back. */
class AroundLight {
    /** What is lit, or was until it has gone. */
    var lit: AroundLit? = null
        private set
    var coat = 0.0
        private set

    /** How far every other letter and cursor has stepped back. */
    var dim = 0.0
        private set
    private var isOn = false
    private var last: Double? = null

    fun show(next: AroundLit?) {
        isOn = next != null
        if (next == null) return
        // Another person's comes up afresh; what stands back stays back.
        if (next.userId != lit?.userId) coat = 0.0
        lit = next
    }

    fun stop() {
        lit = null
        coat = 0.0
        dim = 0.0
        isOn = false
        last = null
    }

    fun step(now: Double): Boolean {
        val dt = (now - (last ?: now)).coerceIn(0.0, 0.05) / SECONDS
        val end = if (isOn) 1.0 else 0.0
        if (lit == null || (coat == end && dim == end)) {
            last = null
            return false
        }
        last = now
        fun toward(x: Double) = if (isOn) minOf(1.0, x + dt) else maxOf(0.0, x - dt)
        coat = toward(coat)
        dim = toward(dim)
        if (!isOn && coat == 0.0 && dim == 0.0) lit = null
        return true
    }

    /** The opacity of what is not theirs. */
    val others: Float get() = (1 - dim * (1 - REST)).toFloat()

    companion object {
        const val SECONDS = 0.22

        /** What is left of a letter that steps back. */
        private const val REST = 0.28
    }
}
