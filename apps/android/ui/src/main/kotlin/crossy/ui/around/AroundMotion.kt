// What moves when the board steps back: how far back it is, and where round it each person is on their
// way to, and apart from that how far the free colours are out from under it. The twin of apps/web/src/around/camera.ts. A clock in, numbers out, so a finger or a press can take over
// at any moment and the tests can hold it at any.

package crossy.ui.around

import androidx.compose.ui.geometry.Offset
import crossy.ui.GridCamera
import crossy.ui.GridModule
import kotlin.math.PI
import kotlin.math.abs

/** A spring with no bounce. */
private class AroundSpring(var x: Double, seconds: Double) {
    var v = 0.0
    var to = x
    private var speed = 2 * PI / seconds

    /** Go somewhere from where it is, as fast as it is going. */
    fun go(end: Double, seconds: Double) {
        to = end
        speed = 2 * PI / seconds
    }

    /** One step. False once it has arrived. */
    fun step(dt: Double): Boolean {
        if (x == to && v == 0.0) return false
        var left = dt
        while (left > 0) {
            val t = minOf(left, 0.004)
            v += (-speed * speed * (x - to) - 2 * speed * v) * t
            x += v * t
            left -= 0.004
        }
        if (abs(x - to) < 0.0004 && abs(v) < 0.004) rest(to)
        return true
    }

    fun rest(at: Double) {
        x = at
        to = at
        v = 0.0
    }
}

internal class AroundMotion {
    /** 1 with the board at its own size, 0 stepped back. */
    private val board = AroundSpring(1.0, seconds = 0.36)
    private val walks = HashMap<String, AroundSpring>()
    private var last: Double? = null

    /** [ratio] is the small board's scale over the board's own. */
    private class Finger(val ratio: Double, val from: Double, var was: Double, var at: Double, var v: Double = 0.0) {
        /** Where they have it now; [was] is where they had it at [at], for how fast they go. */
        var here = from
    }
    private var finger: Finger? = null

    /** Reduced motion: out, across at once, and in. */
    private class Fade(val start: Double, val to: Double)
    private var fade: Fade? = null

    /** The system's back gesture has the board. */
    private var isLeant = false

    /** How much of the picture shows: less than 1 only through a fade. */
    var opacity = 1.0
        private set

    val depth: Double get() = board.x
    val isHeld: Boolean get() = finger != null

    /** At rest at its own size, and at rest away from it. */
    val isAtBoard: Boolean get() = rests(1.0)
    val isAway: Boolean get() = rests(0.0)

    private fun rests(end: Double) = board.x == end && board.to == end && board.v == 0.0 && finger == null && fade == null && !isLeant

    // MARK: People

    /**
     * Where each of them stands now. Somebody whose place changed walks there the short way, if they are to be
     * seen. With the board at its own size no frame runs, so a walk begun there would wait for the next step back
     * and be seen then. So is somebody who is [unseen] for another reason, a free colour under the board.
     */
    fun stand(at: Map<String, Double>, unseen: Set<String> = emptySet()) {
        walks.keys.retainAll(at.keys)
        for ((id, walk) in at) {
            val here = walks[id]
            if (here != null && board.x < HIDDEN && id !in unseen) here.to = AroundPlaces.nearest(walk, to = here.x) else walks[id] = AroundSpring(walk, seconds = 0.5)
        }
    }

    fun walk(id: String): Double? = walks[id]?.x

    // MARK: Going

    /** Go to the board or away from it. [still] for reduced motion: a short fade, and nothing grows or shrinks. */
    fun go(toBoard: Boolean, still: Boolean, now: Double) {
        val to = if (toBoard) 1.0 else 0.0
        isLeant = false
        last = last ?: now
        if (still && board.x != to) {
            // A fade under way turns round where it stands.
            fade = Fade(if (fade == null) now else now - FADE_SECONDS * (1 - opacity), to)
            board.to = board.x
            board.v = 0.0
        } else {
            fade = null
            opacity = 1.0
            board.to = to
        }
    }

    /** The board as it was before any of this, at once. */
    fun stop() {
        board.rest(1.0)
        finger = null
        fade = null
        isLeant = false
        opacity = 1.0
        last = null
    }

    /** The system's back gesture is [progress] of its way: the board leans in by as much as it can and still be away. */
    fun lean(progress: Double) {
        isLeant = true
        fade = null
        opacity = 1.0
        board.rest(LEAN * progress.coerceIn(0.0, 1.0))
    }

    // MARK: Under two fingers

    /** A pinch begins, with the small board [ratio] of the board's own size. */
    fun hold(ratio: Double, now: Double) {
        val held = ratio.coerceIn(0.01, 0.99)
        val scale = held + (1 - held) * board.x
        finger = Finger(held, from = scale, was = scale, at = now)
        fade = null
        isLeant = false
        opacity = 1.0
        board.v = 0.0
    }

    /** A pinch goes on. Whether the board is nearer to being stepped back than to its own size. */
    fun pinch(scale: Double, now: Double): Boolean {
        val held = finger ?: return board.to == 0.0
        val s = rubber(held.from * scale, held.ratio, 1.0)
        held.here = s
        val dt = now - held.at
        if (dt > 0.004) {
            held.v = held.v * 0.5 + (s - held.was) / dt * 0.5
            held.was = s
            held.at = now
        }
        board.rest((s - held.ratio) / (1 - held.ratio))
        return isBack(held, s)
    }

    /** The fingers are up: whether it settles stepped back. The caller says where to with [go]. */
    fun release(now: Double): Boolean {
        val held = finger ?: return board.to == 0.0
        finger = null
        // Fingers that stopped before they lifted throw nothing.
        val v = if (now - held.at > 0.06) 0.0 else held.v
        board.v = (v / (1 - held.ratio)).coerceIn(-9.0, 9.0)
        return isBack(held, held.here + v * 0.12)
    }

    /** Three tenths of the way is enough to mean it, whichever way that is. */
    private fun isBack(held: Finger, s: Double): Boolean {
        val way = 1 - held.ratio
        return if (held.from < (1 + held.ratio) / 2) s < held.ratio + way * 0.3 else s < 1 - way * 0.3
    }

    // MARK: A frame

    /** On to [now]. False once nothing moves. */
    fun step(now: Double): Boolean {
        val dt = (now - (last ?: now)).coerceIn(0.001, 0.032)
        last = now
        var moves = finger != null
        val fading = fade
        if (fading != null) {
            val t = (now - fading.start) / FADE_SECONDS
            if (t >= 1 && board.x != fading.to) board.rest(fading.to)
            opacity = minOf(1.0, abs(1 - maxOf(0.0, t)))
            if (t >= 2) {
                fade = null
                opacity = 1.0
            }
            moves = true
        } else if (finger == null && !isLeant) {
            moves = board.step(dt) || moves
        }
        for (walk in walks.values) moves = walk.step(dt) || moves
        if (!moves) last = null
        return moves
    }

    companion object {
        const val FADE_SECONDS = 0.11

        /** Nearer the board's own size than this, nobody round it is drawn (AroundPicture.people). */
        const val HIDDEN = 0.95

        /** How far in a whole back gesture leans the board before it is let go of. */
        private const val LEAN = 0.3

        /** Past an end a finger moves the board less and less. */
        private fun rubber(x: Double, a: Double, b: Double): Double =
            if (x < a) a - (a - x) * 0.35 else if (x > b) b + (x - b) * 0.2 else x
    }
}

/**
 * How far the free colours are out from under the board. They come in one wave from the reader's own place, both ways
 * round, and go back the way they came. One number, apart from the board's own, so that nothing but the colours is
 * drawn while they move.
 */
internal class AroundFan {
    /** 0 with every one under the board, 1 with every one in its place. */
    private val out = AroundSpring(0.0, OUT_SECONDS)
    private var last: Double? = null

    /** Reduced motion: they fade where they stand. */
    private var fades = false

    /** Under the board, all of them, and staying there. */
    val isIn: Boolean get() = out.x == 0.0 && out.to == 0.0

    /** Out or back, from wherever they are. False where they are on their way there already. */
    fun go(isOut: Boolean, still: Boolean): Boolean {
        val end = if (isOut) 1.0 else 0.0
        if (out.to == end && fades == still) return false
        out.go(end, if (isOut) OUT_SECONDS else IN_SECONDS)
        fades = still
        return true
    }

    fun stop() {
        out.rest(0.0)
        last = null
    }

    /** On to [now], with the board this far from being stepped back. False once nothing moves. */
    fun step(now: Double, depth: Double): Boolean {
        val dt = (now - (last ?: now)).coerceIn(0.001, 0.032)
        last = now
        if (out.to != 0.0 && depth >= BACK_ENOUGH) return out.x != out.to
        val moves = out.step(dt)
        if (!moves) last = null
        return moves
    }

    /** How far one is on its own way. */
    fun way(colour: AroundPlaces.Colour): Float =
        if (fades) 1f else (out.x * (1 + WAVE) - colour.after * WAVE).coerceIn(0.0, 1.0).toFloat()

    /** How much of it shows. */
    fun shows(colour: AroundPlaces.Colour): Float = if (fades) out.x.coerceIn(0.0, 1.0).toFloat() else if (way(colour) > 0) 1f else 0f

    companion object {
        const val OUT_SECONDS = 0.5
        const val IN_SECONDS = 0.36

        /** The last sets off this long after the first, in lengths of one's own way. */
        private const val WAVE = 0.7

        /** How far along the edge each comes from, toward the reader, in walks. */
        const val LEAN = 0.1

        /** How far in under the board each comes from, in its own size. */
        const val UNDER = 1.15f

        /** How far back the board is before they set off. */
        private const val BACK_ENOUGH = 0.2
    }
}

/** The board on the way, as a layer over the board as the room draws it: the whole of what stands on the board goes
 *  with it. Turned about the layer's own corner. */
internal data class AroundLayer(val scale: Float, val x: Float, val y: Float) {
    companion object {
        /** [camera] is where the board is in a frame whose corner is [at], [depth] 1 its own place, 0 the small board's. */
        fun of(camera: GridCamera, at: Offset, back: AroundBack, depth: Float, cols: Int): AroundLayer {
            if (depth == 1f || cols <= 0 || camera.scale <= 0f) return AroundLayer(1f, 0f, 0f)
            val small = back.size.width / (cols * GridModule.UNIT)
            // A finger may pull it a little past either end.
            val scale = maxOf(0.01f, small + (camera.scale - small) * depth) / camera.scale
            val left = back.frame.left + (at.x + camera.offsetX - back.frame.left) * depth
            val top = back.frame.top + (at.y + camera.offsetY - back.frame.top) * depth
            return AroundLayer(scale, left - at.x - camera.offsetX * scale, top - at.y - camera.offsetY * scale)
        }

        /** The small board's scale over this camera's. */
        fun ratio(camera: GridCamera, back: AroundBack, cols: Int): Double =
            if (cols <= 0 || camera.scale <= 0f) 1.0 else (back.size.width / (cols * GridModule.UNIT) / camera.scale).toDouble()
    }
}
