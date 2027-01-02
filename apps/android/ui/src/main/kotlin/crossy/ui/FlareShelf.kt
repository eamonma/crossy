// The flare shelf (design/solve/FLARE.md): what this screen shows when someone calls the room, as a
// pure fold over the store's flare stream with the clock passed in as data. A flare is a hand raised
// at the table, not an alarm: one at a time (F14), pinned where it was sent (F7), gone by itself after
// about five seconds (F10), and it never moves the viewer unless they choose to go (F12, F13). The
// room holds the shelf beside the store, never in it, so a snapshot cannot carry one (F16).

package crossy.ui

import androidx.compose.ui.text.AnnotatedString
import crossy.protocol.Direction
import crossy.store.FlareEvent
import kotlin.math.max

/** One person calling the room, at the square they sent. */
data class FlareCaller(val userId: String, val cell: Int)

/** The clue a flare names, read from the puzzle this phone holds (the wire carries no letters, INV-6). */
data class FlareClue(val number: Int, val isAcross: Boolean, val prose: AnnotatedString, val cells: List<Int>) {
    /** Its words alone, for TalkBack. */
    val text: String get() = prose.text
}

/** What the shelf needs from the room to take a notice: who the viewer is, whether the game is on,
 *  whether the board is on screen, and the clue at a square in a direction (null for a black square,
 *  a square off the grid, or a square no clue runs through that way). */
data class FlareContext(
    val selfUserId: String?,
    val ongoing: Boolean,
    val boardOnScreen: Boolean,
    val clueAt: (cell: Int, isAcross: Boolean) -> FlareClue?,
)

/** The flare on screen. [callers] run oldest first, so the newest is last and wears the wash. */
data class ShownFlare(
    val clue: FlareClue,
    val callers: List<FlareCaller>,
    /** When it first arrived: the marks and the line fade in from here, once. */
    val arrivedAt: Double,
    /** When the marks begin to leave: five seconds after the latest call (F10, F14). */
    val holdUntil: Double,
    /** Where the viewer was before they went, while the way back stands (F12). */
    val wentFrom: GridSelection? = null,
    val wentAt: Double? = null,
) {
    val newest: FlareCaller get() = callers.last()

    /** The two marks' strength: in on arrival, held, out over about 300 ms (F10; F17 under Reduce
     *  Motion). */
    fun marksOpacity(now: Double, reduceMotion: Boolean): Float =
        FlareClock.envelope(now, arrivedAt, holdUntil, reduceMotion)

    /** Whether the line still offers the way back (F12). */
    fun offersBack(now: Double): Boolean = wentAt?.let { now < it + FlareClock.BACK_SECONDS } ?: false

    /** When the line begins to leave: with the marks, or later while it offers the way back. */
    val lineHoldUntil: Double get() = max(holdUntil, wentAt?.let { it + FlareClock.BACK_SECONDS } ?: holdUntil)

    fun lineOpacity(now: Double, reduceMotion: Boolean): Float =
        FlareClock.envelope(now, arrivedAt, lineHoldUntil, reduceMotion)
}

/** The flare's clock, in seconds (F10, F12, F17). */
object FlareClock {
    const val HOLD_SECONDS: Double = 5.0
    const val FADE_IN_SECONDS: Double = 0.15
    const val FADE_OUT_SECONDS: Double = 0.3
    const val REDUCED_FADE_SECONDS: Double = 0.12
    const val BACK_SECONDS: Double = 4.0

    fun fadeIn(reduceMotion: Boolean): Double = if (reduceMotion) REDUCED_FADE_SECONDS else FADE_IN_SECONDS
    fun fadeOut(reduceMotion: Boolean): Double = if (reduceMotion) REDUCED_FADE_SECONDS else FADE_OUT_SECONDS

    /** In from [start], full until [holdUntil], then out. */
    fun envelope(now: Double, start: Double, holdUntil: Double, reduceMotion: Boolean): Float {
        val fadeIn = fadeIn(reduceMotion)
        val fadeOut = fadeOut(reduceMotion)
        return when {
            now < start -> 0f
            now < start + fadeIn -> ((now - start) / fadeIn).toFloat()
            now < holdUntil -> 1f
            now < holdUntil + fadeOut -> (1.0 - (now - holdUntil) / fadeOut).toFloat()
            else -> 0f
        }
    }
}

data class FlareShelf(val shown: ShownFlare? = null) {
    /** What a notice did, for the room to answer: a new flare ducks the board and speaks; a join
     *  speaks again with the new names (F18); anything else is silent. */
    sealed interface Arrival {
        data object None : Arrival
        data class New(val forward: Set<Int>) : Arrival
        data object Joined : Arrival
    }

    data class Step(val shelf: FlareShelf, val arrival: Arrival = Arrival.None)

    /** Take one notice (F7, F14, F15, F16). */
    fun receive(event: FlareEvent, now: Double, context: FlareContext): Step {
        if (!context.ongoing || !context.boardOnScreen) return Step(this)
        if (event.userId == context.selfUserId) return Step(this)
        val across = event.direction == Direction.ACROSS
        val clue = context.clueAt(event.cell, across) ?: context.clueAt(event.cell, !across) ?: return Step(this)
        if (event.cell !in clue.cells) return Step(this)
        val caller = FlareCaller(event.userId, event.cell)
        val current = shown
        if (current != null && current.clue.number == clue.number && current.clue.isAcross == clue.isAcross) {
            val callers = current.callers.filter { it.userId != caller.userId } + caller
            return Step(
                FlareShelf(current.copy(callers = callers, holdUntil = now + FlareClock.HOLD_SECONDS)),
                Arrival.Joined,
            )
        }
        return Step(
            FlareShelf(ShownFlare(clue, listOf(caller), arrivedAt = now, holdUntil = now + FlareClock.HOLD_SECONDS)),
            Arrival.New(clue.cells.toSet()),
        )
    }

    /** The viewer dismissed it, or the game left `ongoing`: gone at once, on this screen only. */
    fun dismissed(): FlareShelf = FlareShelf()

    /** When the shelf next has nothing to show, or null when it shows nothing now. */
    fun endsAt(): Double? = shown?.let { it.lineHoldUntil + FlareClock.FADE_OUT_SECONDS }

    /** Drop the flare once the marks and the line have both left (F10). */
    fun swept(now: Double): FlareShelf = if (endsAt()?.let { now >= it } == true) FlareShelf() else this

    /** Go (F12): the viewer's cursor to the newest caller's square, in the clue's direction, and the
     *  way back to [from]. Null when nothing shows. */
    fun go(from: GridSelection, now: Double): Pair<FlareShelf, GridSelection>? {
        val current = shown ?: return null
        val target = GridSelection(current.newest.cell, current.clue.isAcross)
        return FlareShelf(current.copy(wentFrom = from, wentAt = now)) to target
    }

    /** Back (F12): where the viewer left, while the way back stands. */
    fun back(now: Double): Pair<FlareShelf, GridSelection>? {
        val current = shown ?: return null
        val from = current.wentFrom ?: return null
        if (!current.offersBack(now)) return null
        return FlareShelf(current.copy(wentFrom = null, wentAt = null)).swept(now) to from
    }
}
