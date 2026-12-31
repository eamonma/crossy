// The months of a floor. At rest nothing says when a puzzle was solved. Under a slow hand the lights go down on every
// puzzle but those of one month: the one of the puzzle under the crystal, or the one the table's rim stands at. Only light
// tells them apart, and only how much of it there is: no line, and no colour that is not the puzzles' own. The twin of
// iOS FloorRings, number for number. Pure.

package crossy.floor

import kotlin.math.abs
import kotlin.math.max

class FloorRings internal constructor(count: Int) {
    /** Which month each slab's puzzle was solved in, counted from any. Null while that is not known. */
    var months: List<Int?> = arrayOfNulls<Int>(count).asList()
        private set

    /** The one that has the light. Null from the moment it begins to go. */
    var month: Int? = null
        private set

    /** How far the light is down, 0 to 1, and how much each slab is of the month, 0 to 1. */
    var down = 0f
        private set
    private val share = FloatArray(count)
    private var isSettled = true

    /** Whoever this is has never seen a month, until one has come and gone. */
    var isNew = false
        internal set

    /** The hand that is there now has moved. */
    private var hasMoved = false

    /** Seconds it has been slow. */
    private var slowly = 0f

    /** Another month is under it, and for how long. */
    private var next: Int? = null
    private var nextFor = 0f

    /** How long the month still stays. */
    private var stays = 0f

    /** How fast the rim goes, in turns a second, and the same evened out: a finger is not told of at every frame. */
    private var turned = 0f
    internal var rim = 0f
        private set

    /** It goes at once. */
    private var isCut = false

    /** Shown for somebody with no hand on it. */
    private var asked: Int? = null

    /** There is more than one to be told apart. */
    internal var areMany = false
        private set

    internal fun set(months: List<Int?>) {
        if (months.size != share.size || months == this.months) return
        this.months = months
        areMany = months.filterNotNull().distinct().size > 1
        isSettled = false
        if (areMany) return
        month = null
        down = 0f
        asked = null
        next = null
    }
    internal fun show(month: Int?) {
        asked = month.takeIf { areMany }
        if (asked == null) stays = 0f
    }

    /** A hand comes. What it does from here on is its own. */
    internal fun handComes() {
        hasMoved = false
        slowly = 0f
        asked = null
        turned = 0f
        rim = 0f
    }
    internal fun handMoves() {
        // It rested before it went, which says nothing of how it goes.
        if (!hasMoved && month == null) slowly = 0f
        hasMoved = true
    }

    /** So far in the seconds since the last frame, however often a finger was told of in them. */
    internal fun turns(radians: Float, seconds: Float) {
        turned = abs(radians) / TAU / seconds
    }

    // What a hand is at now, once a step. Each says whether anything still moves, or is waited for.

    internal fun none(dt: Float): Boolean {
        var waits = false
        slowly = 0f
        next = null
        val asked = asked
        if (asked != null) {
            if (month != asked) light(asked)
        } else if (month != null) {
            stays -= dt
            waits = stays > 0
            if (!waits) leave(atOnce = false)
        }
        return fade(dt) || waits
    }

    /** It is for something else, or the crystal is thrown: whatever shows goes at once. */
    internal fun other(dt: Float): Boolean {
        leave(atOnce = true)
        return fade(dt)
    }

    /** On the crystal, over a puzzle of this month, going at so many points a second. [isBusy] while an animal gets up on it. */
    internal fun crystal(on: Int?, speed: Float, isBusy: Boolean, dt: Float, told: MutableList<FloorTold>): Boolean {
        val waits = follow(if (isBusy && month == null) null else on, speed, SLOW * if (isNew) FIRST_SLOW else 1f, FAST, dt, told)
        return fade(dt) || waits
    }

    /** On the table, which stands at this month. [isRim]: the hand has the rim, and turns it. */
    internal fun table(on: Int?, isRim: Boolean, dt: Float, told: MutableList<FloorTold>): Boolean {
        if (isRim) rim = ease(rim, turned, 20f, dt)
        val waits = follow(on, if (isRim) rim else 0f, RIM_SLOW, RIM_FAST, dt, told)
        return fade(dt) || waits
    }

    /** Under a hand that is on this month. Whether another may still come of it if it only keeps still. */
    private fun follow(on: Int?, speed: Float, slow: Float, fast: Float, dt: Float, told: MutableList<FloorTold>): Boolean {
        if (speed > fast) {
            leave(atOnce = true)
            return false
        }
        stays = if (isNew) FIRST_LINGERS else LINGERS
        val now = month
        if (now == null) {
            slowly = if (speed < slow && on != null) slowly + dt else 0f
            if (on == null || slowly < if (hasMoved) SLOW_FOR else REST) return slowly > 0
            light(on)
            told += FloorTold.Month
            return false
        }
        // Between two puzzles it keeps the one it had.
        if (on == null || on == now) {
            next = null
            return false
        }
        nextFor = if (next == on) nextFor + dt else dt
        next = on
        if (nextFor < CHANGES) return true
        light(on)
        told += FloorTold.Month
        return false
    }
    private fun light(month: Int) {
        this.month = month
        next = null
        isCut = false
        isSettled = false
        if (down == 0f) for (i in share.indices) share[i] = if (months[i] == month) 1f else 0f
    }
    private fun leave(atOnce: Boolean) {
        slowly = 0f
        next = null
        stays = 0f
        asked = null
        isCut = isCut || atOnce
        if (month == null) return
        month = null
        // One that was only beginning has not been seen.
        if (down > 0.9f) isNew = false
    }

    /** Three times a rate is as good as all the way there, so each of the seconds is three of them. */
    private fun fade(dt: Float): Boolean {
        val month = month
        val to = if (month == null) 0f else 1f
        if (down != to) {
            down = ease(down, to, 3 / if (to > 0) COMES else GOES * if (isCut) 0.5f else 1f, dt)
            if (abs(down - to) < 0.004f) down = to
        }
        if (month != null && !isSettled) {
            isSettled = true
            for (i in share.indices) {
                val want = if (months[i] == month) 1f else 0f
                if (share[i] == want) continue
                share[i] = ease(share[i], want, 3 / COMES, dt)
                if (abs(share[i] - want) < 0.004f) share[i] = want else isSettled = false
            }
        }
        return down != to || (month != null && !isSettled)
    }

    /** How much light a slab has, against what it has at rest; how much of its own colour it shows for being of the month;
     *  and how much light the ground has. */
    internal fun light(index: Int, isDark: Boolean): Float =
        1 + down * (mix(if (isDark) OTHERS_NIGHT else OTHERS_DAY, if (isDark) MONTH_NIGHT else MONTH_DAY, share[index]) - 1)
    internal fun colour(index: Int): Float = down * share[index]
    internal fun ground(isDark: Boolean): Float = 1 - down * (1 - if (isDark) GROUND_NIGHT else GROUND_DAY)

    /** The iPhone's numbers, settled by a hand there. */
    companion object {
        /** The crystal goes slower than this, in points a second, for so many seconds, and its month shows. A hand that has
         *  come down and has not moved rests for longer, since it may only be pressing something. */
        const val SLOW = 150f
        const val SLOW_FOR = 0.16f
        const val REST = 0.42f

        /** Faster than this it is thrown, and there is none at once. */
        const val FAST = 620f

        /** The same for the rim, in turns a second. It is turned to look back, so nearly any turning is slow. */
        const val RIM_SLOW = 1.1f
        const val RIM_FAST = 2.2f

        /** Seconds another month is under the hand before that one shows, so that none flickers past. */
        const val CHANGES = 0.1f

        /** Seconds a month stays once the hand has gone. */
        const val LINGERS = 0.5f

        /** Seconds the light takes to go down and to come back. Twice as quick for a hand that is about something else. */
        const val COMES = 0.2f
        const val GOES = 0.3f

        /** How much light the other puzzles keep, how much the ground and the table do, and how much more the month has. */
        private const val OTHERS_DAY = 0.24f
        private const val OTHERS_NIGHT = 0.3f
        private const val GROUND_DAY = 0.62f
        private const val GROUND_NIGHT = 0.7f
        private const val MONTH_DAY = 1f
        private const val MONTH_NIGHT = 1.35f

        /** The light the month has besides, of no colour and the same at every place: by night the lamp is far from most. */
        internal const val EVEN_DAY = 0.12f
        internal const val EVEN_NIGHT = 0.3f

        /** How large the month's name is, in points. */
        const val NAME = 44f

        /** For whoever has never seen a month: how much faster still counts as slow, and how much longer it stays. */
        private const val FIRST_SLOW = 1.5f
        private const val FIRST_LINGERS = 2.5f
    }
}

/** Which month each slab's puzzle was solved in, in the plan's order. */
fun FloorWorld.setMonths(months: List<Int?>) = rings.set(months)

/** Whoever this is has never seen one. */
fun FloorWorld.setMonthsNew(isNew: Boolean) {
    rings.isNew = isNew
}

/** One month without a hand, until there is one. Null for none. */
fun FloorWorld.showMonth(month: Int?) = rings.show(month)

/** How much light a slab has while a month shows, over what the ground has then ([dim]). */
fun FloorWorld.ringLight(index: Int): Float = if (rings.down == 0f) 1f else rings.light(index, isDark) / rings.ground(isDark)

/** How much of its own colour it shows for being of the month, 0 to 1, and the light it has for that alone. */
fun FloorWorld.ringColour(index: Int): Float = rings.colour(index)
fun FloorWorld.ringEven(index: Int): Float = rings.colour(index) * if (isDark) FloorRings.EVEN_NIGHT else FloorRings.EVEN_DAY

internal fun FloorWorld.stepRings(dt: Float): Boolean {
    if (!rings.areMany) return false
    if (held != null || takes != null || hockey != null || playing != null || mallets?.isPressed == true) return rings.other(dt)
    if (turning.isInHand) return rings.table(if (shown > 0) rings.months[shown - 1] else null, isRim = true, dt, told)
    val points = crystal.speed.long * camera.scale
    if (crystal.hold == null) return if (points > FloorRings.FAST) rings.other(dt) else rings.none(dt)
    if (crystal.isOnTable) {
        // Caught on its way down it goes on down, and nobody rests on it.
        return if (crystal.isLanding) rings.none(dt) else rings.table(rings.months.last(), isRim = false, dt, told)
    }
    val on = plan.at(crystal.at)
    val isBusy = rider?.let { animals[it].up < 0.95f } ?: false
    return rings.crystal(if (on < 0 || here[on] <= 0.5f) null else rings.months[on], points, isBusy, dt, told)
}
