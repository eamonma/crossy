// The sums everything on the floor is made of: a point of the plane, a point in space, a turn, and the ways a
// number moves toward where it is going. Pure.

package crossy.floor

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

internal const val TAU = (2 * PI).toFloat()

/** Two numbers in one, so that a frame makes no rubbish of them. */
@JvmInline
value class V2 internal constructor(private val packed: Long) {
    val x: Float get() = Float.fromBits((packed shr 32).toInt())
    val y: Float get() = Float.fromBits(packed.toInt())

    operator fun plus(o: V2) = V2(x + o.x, y + o.y)
    operator fun minus(o: V2) = V2(x - o.x, y - o.y)
    operator fun times(k: Float) = V2(x * k, y * k)
    operator fun div(k: Float) = V2(x / k, y / k)
    operator fun div(o: V2) = V2(x / o.x, y / o.y)
    operator fun unaryMinus() = V2(-x, -y)
    fun dot(o: V2): Float = x * o.x + y * o.y
    val long: Float get() = hypot(x, y)
    fun far(from: V2): Float = hypot(x - from.x, y - from.y)
    fun grown(by: Float) = V2(x + by, y + by)
    fun clamped(low: V2, high: V2) = V2(clamp(x, low.x, high.x), clamp(y, low.y, high.y))
    override fun toString() = "($x, $y)"

    companion object {
        val ZERO = V2(0f, 0f)
    }
}

/** Nothing added turns the nothing below nothing into the plain one, so two that are the same are equal. */
fun V2(x: Float, y: Float): V2 =
    V2(((x + 0f).toRawBits().toLong() shl 32) or ((y + 0f).toRawBits().toLong() and 0xFFFFFFFFL))

data class V3(val x: Float, val y: Float, val z: Float) {
    operator fun plus(o: V3) = V3(x + o.x, y + o.y, z + o.z)
    operator fun minus(o: V3) = V3(x - o.x, y - o.y, z - o.z)
    operator fun times(k: Float) = V3(x * k, y * k, z * k)
    operator fun div(k: Float) = V3(x / k, y / k, z / k)
    fun dot(o: V3): Float = x * o.x + y * o.y + z * o.z
    fun cross(o: V3) = V3(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
    val long: Float get() = sqrt(dot(this))
    val unit: V3 get() = this / long

    companion object {
        val ZERO = V3(0f, 0f, 0f)
    }
}

/** A turn. */
data class Quat(val x: Float, val y: Float, val z: Float, val w: Float) {
    operator fun times(o: Quat) = Quat(
        w * o.x + x * o.w + y * o.z - z * o.y,
        w * o.y - x * o.z + y * o.w + z * o.x,
        w * o.z + x * o.y - y * o.x + z * o.w,
        w * o.w - x * o.x - y * o.y - z * o.z,
    )

    fun act(v: V3): V3 {
        val q = V3(x, y, z)
        val t = q.cross(v) * 2f
        return v + t * w + q.cross(t)
    }

    /** Part of the way to another, the short way round. */
    fun toward(o: Quat, t: Float): Quat {
        var d = x * o.x + y * o.y + z * o.z + w * o.w
        val s = if (d < 0) -1f else 1f
        d = min(1f, d * s)
        val a = acos(d)
        val (p, q) = if (a < 1e-3f) (1 - t) to t else sin((1 - t) * a) / sin(a) to sin(t * a) / sin(a)
        val out = Quat(x * p + o.x * q * s, y * p + o.y * q * s, z * p + o.z * q * s, w * p + o.w * q * s)
        val k = 1 / sqrt(out.x * out.x + out.y * out.y + out.z * out.z + out.w * out.w)
        return Quat(out.x * k, out.y * k, out.z * k, out.w * k)
    }

    companion object {
        val NONE = Quat(0f, 0f, 0f, 1f)

        /** Round an axis one long. */
        fun round(angle: Float, axis: V3): Quat {
            val s = sin(angle / 2)
            return Quat(axis.x * s, axis.y * s, axis.z * s, cos(angle / 2))
        }
    }
}

internal val X = V3(1f, 0f, 0f)
internal val Y = V3(0f, 1f, 0f)
internal val Z = V3(0f, 0f, 1f)

/** Something on a spring: `hz` how quick, `damp` how much of the swing is taken out. */
class Spring(at: Float = 0f) {
    var at: Float = at
        internal set
    internal var speed: Float = 0f

    internal fun step(to: Float, hz: Float, damp: Float, dt: Float) {
        val w = hz * TAU
        speed = (speed + w * w * (to - at) * dt) / (1 + 2 * damp * w * dt + w * w * dt * dt)
        at += speed * dt
    }
    internal fun rest(at: Float) {
        this.at = at
        speed = 0f
    }
}

/** Toward [to], and never past it. */
internal fun ease(v: Float, to: Float, rate: Float, dt: Float): Float = v + (to - v) * (1 - exp(-dt * rate))

/** From nought to one, at rest at both ends. */
internal fun swept(t: Float): Float = t * t * t * (10 - 15 * t + 6 * t * t)
internal fun clamp(v: Float, least: Float, most: Float): Float = min(most, max(least, v))
internal fun mix(a: Float, b: Float, t: Float): Float = a + (b - a) * t
internal fun smooth(a: Float, b: Float, v: Float): Float {
    val t = clamp((v - a) / (b - a), 0f, 1f)
    return t * t * (3 - 2 * t)
}

/** The same small number from -0.5 to 0.5 for one place, always. */
internal fun lot(p: V2, k: Float): Float {
    val v = sin(p.x * 12.9898f + p.y * 37.719f + k * 78.233f) * 43758.547f
    return v - floor(v) - 0.5f
}
internal fun V2.absolute() = V2(abs(x), abs(y))
