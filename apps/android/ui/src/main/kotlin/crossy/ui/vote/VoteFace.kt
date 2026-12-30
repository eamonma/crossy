// The reader's own face on the two keys, as a thing that can be moved until its answer has been sent. One owner of
// where it is: the finger while one is down, and otherwise one spring that starts from wherever the finger left it
// and at the finger's own speed. An answer goes to the server a moment after the face has come to rest, and is the
// server's from then on (PROTOCOL.md section 10): the face gives a little under a finger after that, and stays. All
// of it is numbers against a clock that is handed in, so every way a hand can move it is a test (VoteFaceTests).
// The twin of iOS VoteFace. Everything is in dp and seconds.

package crossy.ui.vote

import android.os.SystemClock
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import crossy.ui.SolveHaptic
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.hypot
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The three places the face can rest, on one level, and how far it can be taken. */
internal data class VoteFaceSeats(
    val socket: Offset,
    val keep: Offset,
    val check: Offset,
    val radius: Float,
    /** Half the socket's width: nearer the middle than this is the middle. */
    val half: Float,
    /** Where the face's own middle can be. */
    val bounds: Rect,
) {
    fun of(rest: VoteFaceHold.Rest): Offset = when (rest) {
        VoteFaceHold.Rest.SOCKET -> socket
        VoteFaceHold.Rest.KEEP -> keep
        VoteFaceHold.Rest.CHECK -> check
    }
}

internal class VoteFaceHold(seats: VoteFaceSeats, counted: Rest? = null) {
    enum class Rest {
        SOCKET, KEEP, CHECK;

        val answer: Boolean? get() = if (this == SOCKET) null else this == CHECK

        companion object {
            fun of(answer: Boolean?): Rest = if (answer == null) SOCKET else if (answer) CHECK else KEEP
        }
    }

    var seats = seats
        private set

    /** Where it rests, or is going. */
    var rest = counted ?: Rest.SOCKET
        private set
    var at = seats.of(rest)
        private set
    private var goal = at
    private var speed = Offset.Zero

    /** The answer that has been sent. It cannot be moved. */
    var counted = counted
        private set

    /** The key a finger is down on without having moved. */
    var pressed: Rest? = null
        private set

    /** When it came to rest somewhere that is not yet the answer. */
    private var restedAt: Double? = null
    private var isFalling = false
    var end: Double? = null
    var isStill = false

    private class Hand(
        val from: Offset,
        /** From the finger to the face. Kept, so that the face never jumps to the finger. */
        var offset: Offset,
        val isOnFace: Boolean,
        var hasMoved: Boolean = false,
    ) {
        val hasFace get() = isOnFace || hasMoved
    }

    private var hand: Hand? = null
    private var response = SETTLE
    private var isOver = false
    private var last: Double? = null

    val isHeld: Boolean get() = hand != null

    /** Something here has yet to happen by itself. */
    val isMoving: Boolean get() = hand == null && (at != goal || restedAt != null)

    // MARK: The finger

    fun down(p: Offset) {
        if (hand != null || isOver) return
        if (counted != null) {
            hand = Hand(p, Offset.Zero, isOnFace = true)
            return
        }
        val isOnFace = (p - at).getDistance() <= seats.radius + 10
        hand = Hand(p, at - p, isOnFace)
        speed = Offset.Zero
        // Taking hold of the face, or of anything here, stops an answer that was about to be given.
        restedAt = null
        isFalling = false
        if (!isOnFace) pressed = zone(p.x)
    }

    fun move(p: Offset) {
        val now = hand ?: return
        if (counted != null) {
            // Held where it is, and felt to be.
            at = Offset(goal.x + rubber(p.x - now.from.x, GIVE), goal.y + rubber(p.y - now.from.y, GIVE))
            return
        }
        if (!now.isOnFace && !now.hasMoved) {
            if ((p - now.from).getDistance() < SLOP) return
            // From here on it is one to one, and what the finger had already gone is not made up for.
            now.offset = at - p
            pressed = null
        }
        now.hasMoved = true
        at = held(p + now.offset)
    }

    fun up(p: Offset, thrown: Offset) {
        val now = hand ?: return
        hand = null
        pressed = null
        if (counted != null) return
        if (!now.hasFace) return go(zone(p.x))
        speed = thrown
        go(zone(at.x + if (abs(thrown.x) > SLOW) thrown.x * AHEAD else 0f))
    }

    /** The system took the touch away: the face goes to whatever it is over. */
    fun cancel() {
        val now = hand ?: return
        hand = null
        pressed = null
        if (counted == null) go(if (now.hasFace) zone(at.x) else rest)
    }

    /** By name, for a hand that does not see where the keys are. */
    fun choose(check: Boolean) {
        if (counted == null && !isOver) go(Rest.of(check))
    }

    /** The answer the server has, which may have been given on another device. Null for one that never arrived: the
     *  face is back between the keys, to be moved again. */
    fun take(answer: Boolean?) {
        hand = null
        pressed = null
        go(Rest.of(answer))
        counted = if (answer == null) null else rest
    }

    // MARK: Where it is

    /** What is under the face's own middle. What is lit is what letting go would choose. */
    fun zone(x: Float): Rest = when {
        x < seats.socket.x - seats.half -> Rest.KEEP
        x > seats.socket.x + seats.half -> Rest.CHECK
        else -> Rest.SOCKET
    }

    /** How much of a key's own colour shows for the face over it, from 0 to 1: half at the socket's edge. */
    fun lit(key: Rest): Float {
        val over = if (key == Rest.KEEP) seats.socket.x - at.x else at.x - seats.socket.x
        val t = ((over - seats.half * 0.55f) / (seats.half * 0.9f)).coerceIn(0f, 1f)
        return maxOf(t * t * (3 - 2 * t), if (pressed == key) 0.8f else 0f)
    }

    /** How far the answer on a key has gone in: 0 as the face lands, 1 once it is given. */
    fun sure(key: Rest, now: Double): Float {
        if (counted == key) return 1f
        val from = restedAt
        if (rest != key || from == null || hand != null) return 0f
        return ((now - from) / MOMENT).toFloat().coerceIn(0f, 1f)
    }

    // MARK: The clock

    /** The clock has stood still, and what it missed is not to be made up for in one frame. */
    fun wake() {
        last = null
    }

    /** The answer, the once it is to be given. */
    fun tick(now: Double): Boolean? {
        val dt = (now - (last ?: now)).coerceIn(0.0, 1.0 / 20)
        last = now
        val end = end
        if (end != null && !isOver && now >= end - MARGIN) return timeUp()
        if (hand != null) return null
        if (end != null && counted == null && rest == Rest.SOCKET && !isFalling && now >= end - (if (isStill) LAST / 2 else LAST)) {
            isFalling = true
            goal = seats.keep
            response = if (isStill) 0.2 else FALL
        }
        walk(dt)
        if (rest.answer == null || counted != null) return null
        val from = restedAt
        if (from == null) {
            if ((at - goal).getDistance() < 3 && speed.getDistance() < 60) restedAt = now
            return null
        }
        return if (now - from >= MOMENT) send() else null
    }

    /** The time is over. Whatever the face is over then is the answer, finger or no finger. */
    private fun timeUp(): Boolean? {
        isOver = true
        val now = hand
        if (now != null && counted == null) {
            val over = if (now.hasFace) zone(at.x) else pressed ?: rest
            hand = null
            pressed = null
            go(over)
        }
        return if (rest.answer != null && counted == null) send() else null
    }

    private fun send(): Boolean? {
        restedAt = null
        counted = rest
        return rest.answer
    }

    private fun go(next: Rest) {
        rest = next
        goal = seats.of(next)
        response = SETTLE
        restedAt = null
        isFalling = false
    }

    private fun walk(dt: Double) {
        if (at == goal || dt <= 0) return
        val steps = maxOf(1, ceil(dt * 480).toInt())
        val h = dt / steps
        val w = 2 * PI / response
        val damping = if (isFalling || isStill) 1.0 else DAMPING
        var x = at.x.toDouble()
        var y = at.y.toDouble()
        var dx = speed.x.toDouble()
        var dy = speed.y.toDouble()
        repeat(steps) {
            dx += (-w * w * (x - goal.x) - 2 * damping * w * dx) * h
            dy += (-w * w * (y - goal.y) - 2 * damping * w * dy) * h
            x += dx * h
            y += dy * h
        }
        at = Offset(x.toFloat(), y.toFloat())
        speed = Offset(dx.toFloat(), dy.toFloat())
        if (hypot(x - goal.x, y - goal.y) < 0.25 && hypot(dx, dy) < 3) {
            at = goal
            speed = Offset.Zero
        }
    }

    /** One to one over the keys, and less and less past them. */
    private fun held(p: Offset): Offset {
        fun within(x: Float, low: Float, high: Float) = if (x < low) low + rubber(x - low, 24f) else if (x > high) high + rubber(x - high, 24f) else x
        val b = seats.bounds
        return Offset(within(p.x, b.left, b.right), within(p.y, b.top, b.bottom))
    }

    /** The keys are another size now: the text setting, or another phone. */
    fun stand(next: VoteFaceSeats) {
        if (next == seats) return
        seats = next
        goal = next.of(rest)
        if (hand == null) {
            at = goal
            speed = Offset.Zero
        }
    }

    companion object {
        /** From when the face has come to rest until the answer is given. From letting go it is a second at the most: the
         *  face takes about a third of one to arrive. */
        const val MOMENT = 0.7

        /** How far a finger that came down beside the face goes before it is a slide and not a press. */
        const val SLOP = 8f

        /** The answer has to be on its way by then. */
        const val MARGIN = 0.35

        /** The seconds in which a face nobody has moved falls to Keep solving. */
        const val LAST = 8.0

        /** How far ahead of itself a throw is taken to be going, and the speed under which it is no throw. */
        private const val AHEAD = 0.14f
        private const val SLOW = 120f

        /** How far a sent answer gives under a finger. */
        private const val GIVE = 12f
        private const val SETTLE = 0.32
        private const val DAMPING = 0.84
        private const val FALL = 6.5

        private fun rubber(x: Float, limit: Float): Float = (if (x < 0) -1 else 1) * limit * (1 - 1 / (abs(x) * 0.55f / limit + 1))
    }
}

/** The same, against the screen's own clock. [clock]: seconds that go on whatever the phone's own time is set to, and
 *  while it sleeps. [frame]: waits for the next frame, and says when it is, in seconds. */
@Stable
internal class VoteFace(
    private val scope: CoroutineScope,
    private val clock: () -> Double = { SystemClock.elapsedRealtimeNanos() / 1e9 },
    private val frame: suspend () -> Double = { withFrameNanos { it } / 1e9 },
) {
    private var held: VoteFaceHold? = null
    private var drawn by mutableIntStateOf(0)

    /** Read by what is drawn again for every frame, while it draws, and by nothing else. */
    val hold: VoteFaceHold?
        get() {
            drawn
            return held
        }

    /** The moment the last frame was drawn for. */
    var now = 0.0
        private set
    var onAnswer: (Boolean) -> Unit = {}

    /** A finger tried to move an answer that has been sent. */
    var onTried: () -> Unit = {}

    /** The face was taken hold of, or is over another key than a moment ago. */
    var onFelt: (SolveHaptic?) -> Unit = {}

    /** Whether a hand, or an answer on its way, needs the keys to stay. Told only as it changes. */
    var isBusy by mutableStateOf(false)
        private set
    val isHeld: Boolean get() = held?.isHeld ?: false

    private var running: Job? = null
    private var waking: Job? = null
    private var end: Double? = null

    /** What the vote had been answered with before there were any keys to draw it on. */
    private var first: VoteFaceHold.Rest? = null

    /** The seconds [clock] gives, for whoever says when the vote ends. */
    fun time(): Double = clock()

    private fun note() {
        isBusy = held?.let { it.isHeld || (it.rest != VoteFaceHold.Rest.SOCKET && it.rest != it.counted) } ?: false
        drawn++
    }

    fun begin(counted: VoteFaceHold.Rest?, end: Double?) {
        running?.cancel()
        running = null
        held = held?.let { VoteFaceHold(it.seats, counted) }
        first = counted
        until(end)
        note()
    }

    private fun until(end: Double?) {
        held?.end = end
        this.end = end
        waking?.cancel()
        if (end == null) return
        waking = scope.launch {
            delay(((end - clock() - VoteFaceHold.LAST) * 1000).toLong().coerceAtLeast(0))
            run()
        }
    }

    fun stand(seats: VoteFaceSeats, isStill: Boolean) {
        val now = held ?: VoteFaceHold(seats, first).also {
            it.end = end
            held = it
        }
        now.stand(seats)
        now.isStill = isStill
        note()
    }

    fun down(p: Offset) {
        val now = held ?: return
        now.down(p)
        note()
        if (now.counted != null) return onTried()
        if (now.isHeld) onFelt(null)
    }

    fun move(p: Offset) {
        val now = held ?: return
        val was = now.zone(now.at.x)
        now.move(p)
        note()
        if (now.zone(now.at.x) != was) onFelt(SolveHaptic.TRAVEL_TICK)
    }

    fun up(p: Offset, speed: Offset) {
        held?.up(p, speed)
        note()
        run()
    }

    fun cancel() {
        held?.cancel()
        note()
        run()
    }

    fun choose(check: Boolean) {
        // From the small pair nothing has been drawn yet, so there is nowhere for a face to be.
        val now = held ?: return onAnswer(check)
        if (now.counted != null) return onTried()
        now.choose(check)
        note()
        run()
    }

    /** The answer the server has, or none. */
    fun take(answer: Boolean?) {
        first = answer?.let(VoteFaceHold.Rest::of)
        held?.take(answer)
        note()
        run()
    }

    /** The vote is over, whatever the finger is doing. */
    fun stop() {
        running?.cancel()
        running = null
        until(null)
        held = held?.let { VoteFaceHold(it.seats, it.counted) }
        first = null
        note()
    }

    private val needsFrames: Boolean
        get() {
            val now = held ?: return false
            val end = now.end
            val time = clock()
            return now.isMoving || end != null && time > end - VoteFaceHold.LAST - 0.1 && time < end + 0.2
        }

    private fun run() {
        if (running != null) return
        held?.wake()
        running = scope.launch {
            // The screen's frames are on a clock of their own, which stops while the phone sleeps.
            var ahead: Double? = null
            do {
                val at = frame()
                val time = clock()
                val apart = ahead?.takeIf { time - at - it < 0.25 } ?: (time - at)
                ahead = apart
                now = maxOf(now, at + apart)
                val answer = held?.tick(now)
                note()
                if (answer != null) onAnswer(answer)
            } while (needsFrames)
            running = null
        }
    }
}
