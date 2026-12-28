package crossy.ui.floor

import crossy.floor.FloorCamera
import crossy.floor.FloorShapes
import crossy.floor.Quat
import crossy.floor.V2
import crossy.floor.V3
import crossy.longplayer.Numbers
import crossy.longplayer.heldHalf
import crossy.longplayer.sidesOf
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sqrt
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The light on the back of a puzzle in the hand, as the puzzle has it (design/crews/LONG-PLAYER.md, "The light"). */
class FloorBackLightTests {
    private val half = PI.toFloat()
    private fun lit(turn: Float = half, tip: Float = 0f, isDark: Boolean = false, size: V2 = V2(1f, 1f)) =
        FloatArray(FloorBackLight.NUMBERS).also { FloorBackLight.fill(it, FloorFixture.held(turn, tip), isDark, size, there = 0.4f) }
    private fun FloatArray.row(i: Int) = V3(this[i * 4], this[i * 4 + 1], this[i * 4 + 2])
    private fun near(want: V3, got: V3, what: String) = assertTrue((want - got).long < 1e-4f, "$what: wanted $want, got $got")
    private fun unit(v: List<Double>) = V3(v[0].toFloat(), v[1].toFloat(), v[2].toFloat()).unit

    @Test
    fun `with its back square to the reader, the lights are where the reader has them`() {
        val lit = lit()
        near(unit(Numbers.light.sun), lit.row(0), "the sun")
        near(unit(Numbers.light.key), lit.row(1), "the key")
        near(unit(Numbers.light.bar), lit.row(2), "the bar")
        near(V3(0f, 0f, 1f), lit.row(3), "the reader")
        near(V3(0f, FloorCamera.UP.z, FloorCamera.NEAR.z), lit.row(4), "the floor's up")
    }

    /** Turned past its back its right side comes to the reader, so the reader is to its left. */
    @Test
    fun `turned, its light turns`() {
        val past = lit(turn = half + 0.35f).row(3)
        assertTrue(abs(abs(past.x) - 0.3429f) < 1e-3f, "$past")
        assertTrue(lit(turn = half + 0.35f).row(0).x != lit().row(0).x)
        assertTrue(abs(lit(tip = 0.2f).row(3).y) > 0.19f)
    }

    @Test
    fun `it has the day's light or the night's, its own clay, its sides, and how far it has come up`() {
        val narrow = lit(size = V2(0.6f, 1.2f))
        assertEquals(listOf(0.5f, 1f, 0.5f * 0.98f, 0.98f), narrow.slice(36..39))
        assertEquals(0.4f, narrow[8 * 4 + 3])
        assertEquals(Numbers.light.day.sun[0].toFloat() to 0f, narrow[20] to narrow[23])
        val night = lit(isDark = true)
        assertEquals(Numbers.light.night.sun[0].toFloat() to 1f, night[20] to night[23])
        assertEquals(Numbers.colours(isDark = true).clay[0] / 255f, night[32])
    }

    // How large the back is, which is as its front is seen through the glass

    /** Where on the foot a ray comes down that leaves the eye this far off its middle: straight in at the dome. */
    private fun comesDown(off: Double, eye: Double): Double {
        val ball = FloorShapes.BALL_RADIUS.toDouble()
        val z = eye + FloorShapes.MIDDLE
        val long = sqrt(1 + off * off)
        val dx = off / long
        val dz = -1 / long
        val over = z - FloorShapes.BALL_MIDDLE
        val b = dz * over
        val t = -b - sqrt(b * b - over * over + ball * ball)
        val x = dx * t
        val y = z + dz * t
        val nx = x / ball
        val nz = (y - FloorShapes.BALL_MIDDLE) / ball
        val bends = 1 / 1.5
        val c = -(nx * dx + nz * dz)
        val m = bends * c - sqrt(1 - bends * bends * (1 - c * c))
        return x - (bends * dx + m * nx) / (bends * dz + m * nz) * y
    }
    private fun seen(onFoot: Double, eye: Double): Double {
        var low = 0.0
        var high = 1.2 / eye
        repeat(50) {
            val off = (low + high) / 2
            if (comesDown(off, eye) < onFoot) low = off else high = off
        }
        return low * eye
    }

    /** The three numbers of the lens are the crystal's shape. If that changes here, they do too. */
    @Test
    fun `a front is as large through this crystal as the shared numbers say, from as near or far as a screen has it`() {
        val held = Numbers.held
        assertEquals(held.middle, FloorShapes.MIDDLE.toDouble(), 1e-6)
        for (eye in listOf(8.5, 12.0, 16.0, 17.3, 30.0)) for (side in listOf(0.3, 0.6, 0.8, 0.94, 1.0)) {
            val wanted = seen(minOf(held.half, held.half * side / held.shows), eye)
            val back = heldHalf(sidesOf(side, 1.0), eye, PI)
            assertEquals(1.0, back.tall * eye / (eye - held.middle) / wanted, 0.002, "$side from $eye")
        }
    }
}
