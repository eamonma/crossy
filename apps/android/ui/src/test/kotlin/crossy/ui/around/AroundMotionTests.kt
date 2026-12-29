// The one thing that moves as the board steps back (apps/web/src/around/camera.ts): under the fingers exactly, on
// a spring without them, and either at any moment.

package crossy.ui.around

import crossy.ui.GridCamera
import crossy.ui.GridModule
import crossy.ui.SolveLayout
import crossy.ui.SolveSafeArea
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs

class AroundMotionTests {
    /** Run the springs until nothing moves. */
    private fun settle(motion: AroundMotion, from: Double): Double {
        var t = from
        repeat(600) {
            t += 1.0 / 120
            if (!motion.step(t)) return t
        }
        error("it never came to rest")
    }

    @Test
    fun `it goes away and comes back, and rests exactly at either end`() {
        val m = AroundMotion()
        assertTrue(m.isAtBoard)
        m.go(toBoard = false, still = false, now = 0.0)
        val t = settle(m, 0.0)
        assertEquals(0.0, m.depth)
        assertTrue(m.isAway)
        assertTrue(t < 0.7, "quick")
        m.go(toBoard = true, still = false, now = t)
        settle(m, t)
        assertEquals(1.0, m.depth)
        assertTrue(m.isAtBoard)
    }

    @Test
    fun `it turns round from where it stands`() {
        val m = AroundMotion()
        m.go(toBoard = false, still = false, now = 0.0)
        for (i in 1..12) m.step(i / 120.0)
        val half = m.depth
        assertTrue(half > 0 && half < 1)
        m.go(toBoard = true, still = false, now = 0.1)
        assertEquals(half, m.depth, "a press moves nothing at once")
    }

    @Test
    fun `a pinch has the board exactly, and gives a little past its ends`() {
        val m = AroundMotion()
        m.hold(ratio = 0.6, now = 0.0)
        m.pinch(0.8, 0.1)
        assertEquals(0.5, m.depth, 0.0001, "half the way from 1 to 0.6")
        m.pinch(0.4, 0.2)
        assertTrue(m.depth < 0 && m.depth > -0.3)
        m.pinch(1.3, 0.3)
        assertTrue(m.depth > 1 && m.depth < 1.3)
    }

    @Test
    fun `three tenths of the way is enough, whichever way that is`() {
        for ((scale, away) in listOf(0.95 to false, 0.86 to true)) {
            val m = AroundMotion()
            m.hold(0.6, 0.0)
            m.pinch(scale, 0.2)
            assertEquals(away, m.release(0.4), "$scale")
        }
        for ((scale, away) in listOf(1.1 to true, 1.3 to false)) {
            val m = AroundMotion()
            m.go(toBoard = false, still = false, now = 0.0)
            settle(m, 0.0)
            m.hold(0.6, 5.0)
            m.pinch(scale, 5.2)
            assertEquals(away, m.release(5.4), "$scale")
        }
    }

    @Test
    fun `a flick is enough too, and fingers that stopped throw nothing`() {
        fun letGo(at: Double): Boolean {
            val m = AroundMotion()
            m.hold(0.6, 0.0)
            for (i in 1..6) m.pinch(1 - i * 0.018, i * 0.016)
            return m.release(at)
        }
        assertTrue(letGo(0.1), "moving as they lifted")
        assertFalse(letGo(0.4), "still as they lifted")
    }

    @Test
    fun `fingers take it mid-way, from where it stands`() {
        val m = AroundMotion()
        m.go(toBoard = false, still = false, now = 0.0)
        for (i in 1..10) m.step(i / 120.0)
        val was = m.depth
        m.hold(0.6, 0.1)
        m.pinch(1.0, 0.12)
        assertEquals(was, m.depth, 0.0001)
        assertTrue(m.step(0.2), "held")
        assertEquals(was, m.depth, 0.0001, "and no spring pulls under a finger")
    }

    @Test
    fun `reduced motion fades and nothing travels`() {
        val m = AroundMotion()
        m.go(toBoard = false, still = true, now = 0.0)
        val seen = HashSet<Double>()
        var least = 1.0
        var t = 0.0
        while (m.step(t) && t < 2) {
            seen += m.depth
            least = minOf(least, m.opacity)
            t += 1.0 / 120
        }
        assertEquals(setOf(0.0, 1.0), seen + m.depth, "at one end or the other, never between")
        assertTrue(least < 0.15)
        assertEquals(1.0, m.opacity)
        assertTrue(t < 0.3)
    }

    /** The system's back gesture, on its way across: the board leans toward its own size, and stands back up if
     *  the gesture is let go of. */
    @Test
    fun `the back gesture leans the board back in, and letting go of it stands it away again`() {
        val m = AroundMotion()
        m.go(toBoard = false, still = false, now = 0.0)
        val t = settle(m, 0.0)
        m.lean(0.5)
        val half = m.depth
        m.lean(1.0)
        assertTrue(half > 0 && m.depth > half && m.depth < 0.5, "a look at where it goes, not the way there")
        m.go(toBoard = false, still = false, now = t)
        settle(m, t)
        assertTrue(m.isAway)
    }

    @Test
    fun `somebody whose place changed walks the short way`() {
        val m = AroundMotion()
        m.stand(mapOf("a" to 0.2, "b" to 2.0))
        assertEquals(0.2, m.walk("a"))
        m.go(toBoard = false, still = false, now = 0.0)
        settle(m, 0.0)
        m.stand(mapOf("a" to 3.8, "c" to 1.0))
        assertNull(m.walk("b"))
        assertEquals(1.0, m.walk("c"), "somebody new stands where they stand")
        m.step(5.0)
        for (i in 1..4) m.step(5 + i / 60.0)
        val on = m.walk("a")!!
        assertTrue(on < 0.2 && on > -0.2)
    }

    @Test
    fun `a place that changed while the board was at its own size is taken at once`() {
        val m = AroundMotion()
        m.stand(mapOf("you" to 0.42, "maya" to 2.42))
        m.stand(mapOf("you" to 0.42, "maya" to 1.42, "theo" to 3.42))
        assertEquals(1.42, m.walk("maya"))
        m.go(toBoard = false, still = false, now = 0.0)
        m.step(0.01)
        assertEquals(1.42, m.walk("maya"), "still, as the board goes")
    }

    // MARK: The free colours

    private val near = AroundPlaces.Colour(walk = 0.7, after = 0.0, side = 1)
    private val far = AroundPlaces.Colour(walk = 2.4, after = 1.0, side = 1)

    @Test
    fun `the colours come in one wave, and turn round wherever they are`() {
        val fan = AroundFan()
        assertTrue(fan.isIn)
        fan.go(isOut = true, still = false)
        assertFalse(fan.isIn)
        // Not before the board is back.
        fan.step(0.0, depth = 0.6)
        assertTrue(fan.step(0.1, depth = 0.6), "and it waits for that")
        assertEquals(0f, fan.way(near))
        var t = 0.1
        var moved = 0f to 0f
        fun frame(): Float {
            t += 1.0 / 60
            fan.step(t, depth = 0.0)
            val now = fan.way(near) to fan.way(far)
            return maxOf(abs(now.first - moved.first), abs(now.second - moved.second)).also { moved = now }
        }
        repeat(7) { assertTrue(frame() < 0.3f, "nothing jumps") }
        assertTrue(moved.first > moved.second, "the nearest first")
        val half = moved.first
        fan.go(isOut = false, still = false)
        assertEquals(half, fan.way(near), "from where it is")
        repeat(3) { assertTrue(frame() < 0.3f) }
        fan.go(isOut = true, still = false)
        repeat(70) { assertTrue(frame() < 0.3f) }
        assertEquals(1f to 1f, moved)
        fan.go(isOut = false, still = false)
        repeat(60) { assertTrue(frame() < 0.3f) }
        assertTrue(fan.isIn)
        assertFalse(fan.step(t + 1, depth = 0.0))
    }

    @Test
    fun `with reduced motion the colours fade where they stand`() {
        val fan = AroundFan()
        fan.go(isOut = true, still = true)
        for (i in 1..8) {
            fan.step(i / 60.0, depth = 0.0)
            assertEquals(1f, fan.way(near))
            assertEquals(fan.shows(near), fan.shows(far))
        }
        assertTrue(fan.shows(far) > 0 && fan.shows(far) < 1)
    }

    // MARK: The board on the way

    /** The whole room draws one board: at its own size untouched, away in the small board's place, zoomed in or not. */
    @Test
    fun `the board's layer leaves it alone at its own size, and puts the whole of it in the small one's place`() {
        val layout = SolveLayout.make(412f, 811f, SolveSafeArea(0f, 0f))
        val board = layout.boardFrame(15, 15)
        val back = AroundPlaces.stepBack(board, layout.boardBand, 4)!!
        val fit = GridCamera.initial(board.width, board.height, 15, 15)
        val close = fit.zoomed(2f, 100f, 100f, board.width, board.height, 15, 15)
        for (camera in listOf(fit, close)) {
            assertEquals(AroundLayer(1f, 0f, 0f), AroundLayer.of(camera, board.topLeft, back, 1f, 15))
            val away = AroundLayer.of(camera, board.topLeft, back, 0f, 15)
            val left = board.left + away.x + camera.offsetX * away.scale
            val top = board.top + away.y + camera.offsetY * away.scale
            assertEquals(back.frame.left, left, 0.05f)
            assertEquals(back.frame.top, top, 0.05f)
            assertEquals(back.size.width, 15 * GridModule.UNIT * camera.scale * away.scale, 0.05f)
        }
    }
}
