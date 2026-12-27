// The one view over the floor: a reader leaning a little toward it, so what is near is a touch larger. The same
// sums find what a finger is on and say where the shaders draw. In what is drawn `x` goes right, `y` up the
// screen, so away from the reader, and `z` up off the floor. Points are the phone's own dp.

package crossy.floor

import kotlin.math.max
import kotlin.math.min

/** The screen in points, and what stands over each of its edges. */
data class FloorFrame(
    val size: V2, val top: Float = 0f, val left: Float = 0f, val bottom: Float = 0f, val right: Float = 0f,
    /** How much of what is at its foot is the card's and the bell's. The rest is the phone's own. */
    val strip: Float = FloorBell.STRIP,
) {
    /** How far the eye is, in points. Far, so the lean is slight. */
    internal val focal: Float get() = 3.4f * max(size.x, size.y)
    internal val room: V2 get() = V2(max(1f, size.x - left - right), max(1f, size.y - top - bottom))
}

data class FloorCamera(
    /** The floor's point in the middle of the screen, and how many points one place is there. */
    val at: V2,
    val scale: Float,
) {
    data class Seen(val at: V2, val scale: Float)

    private fun away(frame: FloorFrame): Float = frame.focal / scale

    /** Where the eye is. */
    fun eye(frame: FloorFrame): V3 = V3(at.x, -at.y, 0f) + NEAR * away(frame)

    /** Where a point is on the screen, and how many points one place is there. */
    fun see(p: V3, frame: FloorFrame): Seen {
        val d = p - eye(frame)
        val s = frame.focal / max(0.01f, -d.dot(NEAR))
        return Seen(frame.size / 2f + V2(d.dot(RIGHT), -d.dot(UP)) * s, s)
    }

    /** Where a point of the screen is on a level so high over the floor, as the table's top is. */
    internal fun onLevel(p: V2, high: Float, frame: FloorFrame): V2 {
        val eye = eye(frame)
        val ray = RIGHT * ((p.x - frame.size.x / 2) / frame.focal) + UP * ((frame.size.y / 2 - p.y) / frame.focal) - NEAR
        val at = eye + ray * ((high - eye.z) / ray.z)
        return V2(at.x, -at.y)
    }

    /** Where a point of the screen is on the floor. */
    fun floor(p: V2, frame: FloorFrame): V2 {
        val right = (p.x - frame.size.x / 2) / frame.focal
        val up = (frame.size.y / 2 - p.y) / frame.focal
        val away = away(frame)
        val dy = -up * away / (COSINE - up * SINE)
        return V2(at.x + right * (away - dy * SINE), at.y + dy)
    }

    /** From the floor to OpenGL's clip space, a column at a time, nearer things with less depth. */
    fun matrix(frame: FloorFrame): FloatArray {
        val eye = eye(frame)
        // Close round the floor, so that a shadow a hair over a slab is over it at any scale.
        val first = away(frame) * 0.4f
        val last = away(frame) * 3
        val wide = 2 * frame.focal / frame.size.x
        val high = 2 * frame.focal / frame.size.y
        val deep = (last + first) / (first - last)
        val off = 2 * first * last / (first - last)
        val depth = NEAR * deep
        return floatArrayOf(
            RIGHT.x * wide, UP.x * high, depth.x, -NEAR.x,
            RIGHT.y * wide, UP.y * high, depth.y, -NEAR.y,
            RIGHT.z * wide, UP.z * high, depth.z, -NEAR.z,
            -RIGHT.dot(eye) * wide, -UP.dot(eye) * high, -NEAR.dot(eye) * deep + off, NEAR.dot(eye),
        )
    }

    /** Closer, further or along, with [held] kept under the point of the screen it was taken by. Never past the
     *  whole of the floor, and never so far aside that nothing of it is in view. */
    fun moved(scale: Float, held: V2, under: V2, whole: FloorCamera, edges: FloorBox, frame: FloorFrame): FloorCamera {
        if (scale <= whole.scale * 1.001f) return whole
        val near = copy(scale = min(scale, max(CLOSEST, whole.scale)))
        val seen = frame.room / near.scale * 0.9f
        val slack = V2(
            max(0f, edges.right - edges.left - seen.x) / 2 + 0.25f, max(0f, edges.bottom - edges.top - seen.y) / 2 + 0.25f,
        )
        return near.copy(at = (at + held - near.floor(under, frame)).clamped(whole.at - slack, whole.at + slack))
    }

    companion object {
        /** How far the reader leans off straight down: the sine and cosine of 0.3. */
        private const val SINE = 0.29552f
        private const val COSINE = 0.955336f

        /** The largest a place is with the whole floor in view, as a share of the shorter side. */
        const val LARGEST = 0.36f

        /** The closest a reader can come. */
        const val CLOSEST = 330f

        /** To the right, up the screen, and toward the reader. */
        val RIGHT = V3(1f, 0f, 0f)
        val UP = V3(0f, COSINE, SINE)
        val NEAR = V3(0f, -SINE, COSINE)

        /** The view with all of the floor in it. */
        fun whole(edges: FloorBox, frame: FloorFrame): FloorCamera {
            val most = min(frame.size.x, frame.size.y) * LARGEST
            var camera = FloorCamera(V2(edges.left + edges.right, edges.top + edges.bottom) / 2f, 50f)
            // The lean makes the near edge wider than the far one, so the fit is found by trying.
            repeat(8) {
                var (left, top) = Float.POSITIVE_INFINITY to Float.POSITIVE_INFINITY
                var (right, bottom) = Float.NEGATIVE_INFINITY to Float.NEGATIVE_INFINITY
                for (x in floatArrayOf(edges.left, edges.right)) for (y in floatArrayOf(edges.top, edges.bottom)) {
                    val at = camera.see(V3(x, -y, 0f), frame).at
                    left = min(left, at.x)
                    top = min(top, at.y)
                    right = max(right, at.x)
                    bottom = max(bottom, at.y)
                }
                val room = frame.room
                val scale = min(most, camera.scale * min(room.x / (right - left), room.y / (bottom - top)))
                val off = V2(left + right, top + bottom) / 2f - (V2(frame.left, frame.top) + room / 2f)
                camera = FloorCamera(camera.at + off / scale, scale)
            }
            return camera
        }
    }
}
