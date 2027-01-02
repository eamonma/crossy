package crossy.studio.ui

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max

/**
 * What the grid shows of its letters and black squares while they change: how far in each letter is, how new, how black each
 * square. Whoever changes the puzzle says what changed, and time does the rest. Every value moves toward where it should be from
 * where it is, so anything may change its mind halfway and nothing jumps. The twin of apps/web/src/studio/motion/scene.ts.
 * Times are in milliseconds.
 */
internal class GridScene(val count: Int) {
    /** The letter drawn, and how far in it is, nought to one. */
    val letter = Array(count) { "" }
    val ink = FloatArray(count)

    /** One when the letter has just arrived, then down to nought. */
    val fresh = FloatArray(count)

    /** Nought for a letter autofill holds or suggests, one for the maker's own. */
    val own = FloatArray(count) { 1f }

    /** A word that was tried and came straight out leaves its letter here, faint and brief. */
    val ghost = Array(count) { "" }
    val ghostInk = FloatArray(count)

    /** The light on a square whose entry was just filled. */
    val light = FloatArray(count)
    val black = FloatArray(count)

    /** One for a suggested black square, which is loose in its square, and nought for the maker's, which fills it. */
    val loose = FloatArray(count)

    private val target = Array(count) { "" }
    private val ownTo = FloatArray(count) { 1f }
    private val blackTo = FloatArray(count)
    private val looseTo = FloatArray(count)

    private sealed interface Change {
        val square: Int
        data class Letter(override val square: Int, val letter: String, val isOwn: Boolean) : Change
        data class Own(override val square: Int, val isOwn: Boolean) : Change
        data class Black(override val square: Int, val isOn: Boolean, val isLoose: Boolean) : Change
    }
    private class Waiting(val at: Float, val change: Change)

    private var now = 0f
    private val waiting = mutableListOf<Waiting>()
    private val moving = BooleanArray(count)
    private var moves = 0

    val isStill: Boolean get() = waiting.isEmpty() && moves == 0

    /** How much of the square a black square takes, side by side. */
    fun side(square: Int): Float = black[square] * (1 - loose[square] * (1 - LOOSE))

    /** The letter a square has or is about to have: what counts as there. */
    fun wanted(square: Int): String =
        waiting.lastOrNull { it.change is Change.Letter && it.change.square == square }?.let { (it.change as Change.Letter).letter } ?: target[square]
    fun isOwn(square: Int): Boolean = ownTo[square] == 1f
    fun isBlack(square: Int): Boolean = blackTo[square] == 1f
    fun isLoose(square: Int): Boolean = isBlack(square) && looseTo[square] == 1f

    // MARK: Saying what changed

    /**
     * Put a letter in, or take it out with "". The last word on a square wins. `from`: how far in it starts, for a letter typed by
     * hand, which is there at the press.
     */
    fun write(square: Int, letter: String, isOwn: Boolean, delay: Float = 0f, from: Float = 0f) {
        // What was still to come of this square is no longer to.
        waiting.removeAll { it.change.square == square && it.change !is Change.Black }
        if (delay > 0) {
            waiting += Waiting(now + delay, Change.Letter(square, letter, isOwn))
            return
        }
        put(square, letter, isOwn)
        if (from > 0 && letter.isNotEmpty()) {
            ink[square] = max(ink[square], from)
            own[square] = ownTo[square]
        }
    }

    private fun put(square: Int, next: String, isOwn: Boolean) {
        move(square)
        target[square] = next
        if (next.isEmpty()) return
        ownTo[square] = if (isOwn) 1f else 0f
        if (next == letter[square] && ink[square] >= 0.02f) return
        // A letter over another starts again, but not from nothing: a square that keeps changing stays faint and does not flash.
        if (letter[square].isNotEmpty()) ink[square] *= 0.35f
        if (ink[square] < 0.02f) own[square] = ownTo[square]
        letter[square] = next
        fresh[square] = 1f
    }

    /** A suggested letter becomes the maker's, or the other way. */
    fun keep(square: Int, isOwn: Boolean, delay: Float = 0f) {
        waiting.removeAll { it.change is Change.Own && it.change.square == square }
        val coming = waiting.indexOfFirst { it.change is Change.Letter && it.change.square == square }
        if (coming >= 0) {
            val change = waiting[coming].change as Change.Letter
            waiting[coming] = Waiting(waiting[coming].at, change.copy(isOwn = isOwn))
        }
        if (delay > 0) {
            waiting += Waiting(now + delay, Change.Own(square, isOwn))
            return
        }
        move(square)
        ownTo[square] = if (isOwn) 1f else 0f
        if (isOwn) light[square] = max(light[square], 0.5f)
    }

    /** A black square in or out. One that is there already goes from loose to whole, or back. */
    fun blacken(square: Int, isOn: Boolean, isLoose: Boolean, delay: Float = 0f) {
        waiting.removeAll { it.change is Change.Black && it.change.square == square }
        if (delay > 0) {
            waiting += Waiting(now + delay, Change.Black(square, isOn, isLoose))
            return
        }
        move(square)
        val wasThere = black[square] > 0
        blackTo[square] = if (isOn) 1f else 0f
        // One on its way out goes as it was.
        if (isOn) looseTo[square] = if (isLoose) 1f else 0f
        if (!wasThere) loose[square] = looseTo[square]
    }

    /** A word that did not last: its letters show for a moment in the squares that are empty. */
    fun whisper(squares: List<Int>, word: String, strength: Float) {
        squares.zip(word.toList()) { square, letter ->
            if (target[square].isNotEmpty()) return@zip
            ghost[square] = "$letter"
            ghostInk[square] = max(ghostInk[square], strength)
            move(square)
        }
    }

    fun shine(square: Int, strength: Float) {
        light[square] = max(light[square], strength)
        move(square)
    }

    private fun move(square: Int) {
        if (!moving[square]) moves += 1
        moving[square] = true
    }

    // MARK: Time

    fun step(time: Float) {
        now += time
        take { it.at <= now }
        if (moves == 0) return
        for (square in 0 until count) {
            if (!moving[square]) continue
            val isHere = target[square].isNotEmpty()
            ink[square] = toward(ink[square], if (isHere) 1f else 0f, time, if (isHere) 60f else 110f)
            if (!isHere && ink[square] == 0f) letter[square] = ""
            fresh[square] = toward(fresh[square], 0f, time, 320f)
            light[square] = toward(light[square], 0f, time, 320f)
            ghostInk[square] = toward(ghostInk[square], 0f, time, 120f)
            own[square] = toward(own[square], ownTo[square], time, 90f)
            black[square] = toward(black[square], blackTo[square], time, 55f)
            loose[square] = toward(loose[square], looseTo[square], time, 60f)
            if (isAtRest(square)) rest(square)
        }
    }

    private fun isAtRest(square: Int) = ink[square] == (if (target[square].isEmpty()) 0f else 1f) && fresh[square] == 0f && light[square] == 0f &&
        ghostInk[square] == 0f && own[square] == ownTo[square] && black[square] == blackTo[square] && loose[square] == looseTo[square]

    private fun rest(square: Int) {
        moving[square] = false
        moves -= 1
    }

    private fun take(isDue: (Waiting) -> Boolean) {
        if (waiting.none(isDue)) return
        val due = waiting.filter(isDue)
        waiting.removeAll(isDue)
        for (one in due) when (val change = one.change) {
            is Change.Letter -> put(change.square, change.letter, change.isOwn)
            is Change.Own -> keep(change.square, change.isOwn)
            is Change.Black -> blacken(change.square, change.isOn, change.isLoose)
        }
    }

    /** Everything at its end at once. */
    fun settle() {
        take { true }
        for (square in 0 until count) {
            letter[square] = target[square]
            ink[square] = if (target[square].isEmpty()) 0f else 1f
            fresh[square] = 0f
            light[square] = 0f
            ghostInk[square] = 0f
            own[square] = ownTo[square]
            black[square] = blackTo[square]
            loose[square] = looseTo[square]
            moving[square] = false
        }
        moves = 0
    }

    companion object {
        /** How much of its square a suggested black square takes, side by side: the website's own. */
        const val LOOSE = 13f / 18f

        private fun toward(value: Float, to: Float, time: Float, over: Float): Float {
            val next = to + (value - to) * exp(-time / over)
            return if (abs(next - to) < 0.004f) to else next
        }
    }
}
