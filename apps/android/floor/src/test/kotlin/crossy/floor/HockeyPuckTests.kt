package crossy.floor

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sign
import kotlin.math.sin
import kotlin.math.sqrt
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal fun long(x: Double, y: Double): Double = sqrt(x * x + y * y)

/** The glass as a puck: it runs, comes off a wall true, and nothing passes through anything at any speed. The twin of iOS
 *  HockeyPuckTests by name. */
class HockeyPuckTests {
    private val rink = HockeyRink()
    private val step = HockeyRink.STEP
    private val fastest = HockeyNumbers.own.glass.fastest
    private val room = HockeyPuck.RADIUS + HockeyMallet.RADIUS
    private val HockeyPuck.fast get() = long(dx, dy)

    @Test
    fun atTheTopSpeed_itNeverPassesThroughAMallet_stillOrDrivenAtIt() {
        val dice = HockeyDice(3)
        var met = 0
        repeat(3000) {
            val mallet = HockeyMallet(200 + (dice.next() - 0.5) * 120, rink.middleY + 130)
            val puck = HockeyPuck(mallet.x + (dice.next() - 0.5) * 110, mallet.y - 63 - dice.next() * 60, 0.0, 0.0)
            puck.dx = (dice.next() - 0.5) * 600
            puck.dy = fastest * (0.3 + 0.7 * dice.next())
            val drive = -dice.next() * 7000
            var side = sign(puck.y - mallet.y)
            val knocks = HockeyKnocks()
            repeat(60) {
                mallet.move(mallet.x, max(rink.middleY + 40, mallet.y + drive * step), step)
                puck.step(mallet, null, rink, step, knocks)
                val far = long(puck.x - mallet.x, puck.y - mallet.y)
                assertTrue(far >= room - 0.05 || puck.goal != null)
                if (far < room + 1) met++
                if (puck.goal == null && abs(puck.x - mallet.x) < 20 && far < 200) assertEquals(side, sign(puck.y - mallet.y), "through it")
                else side = sign(puck.y - mallet.y)
            }
        }
        assertTrue(met > 500)
    }

    @Test
    fun aStillWallAndAStillMalletGiveNoSpeed_andItStaysIn() {
        val dice = HockeyDice(9)
        for (round in 0 until 300) {
            val puck = HockeyPuck(rink.middleX + (dice.next() - 0.5) * 200, rink.middleY + (dice.next() - 0.5) * 200, 0.0, 0.0)
            val a = dice.next() * 7
            puck.dx = cos(a) * fastest
            puck.dy = sin(a) * fastest
            val mallet = HockeyMallet(rink.middleX, rink.middleY + 170)
            if (long(puck.x - mallet.x, puck.y - mallet.y) < 60) continue
            var energy = puck.fast
            val knocks = HockeyKnocks()
            for (k in 0 until 2400) {
                if (puck.goal != null) break
                puck.step(mallet.takeIf { round % 2 == 0 }, null, rink, step, knocks)
                assertTrue(puck.fast <= energy + 1e-6)
                energy = puck.fast
                assertTrue(puck.goal != null || rink.holds(puck.x, puck.y), "out at ${puck.x}, ${puck.y}")
            }
        }
    }

    @Test
    fun itRunsFar_andLiesWhereItStops() {
        val puck = HockeyPuck(60.0, 376.0, 1400.0, 0.0)
        val knocks = HockeyKnocks()
        var far = 0.0
        var steps = 0
        while (puck.fast > 0 && steps++ < 240 * 30) {
            val x = puck.x
            val y = puck.y
            puck.step(null, null, rink, step, knocks)
            far += long(puck.x - x, puck.y - y)
        }
        assertTrue(far > 2200, "several times across")
        assertEquals(0.0, puck.fast)
        val (x, y) = puck.x to puck.y
        repeat(240) { puck.step(null, null, rink, step, knocks) }
        assertEquals(x to y, puck.x to puck.y)
    }

    @Test
    fun offAStraightWallItLeavesAsItCame() {
        val puck = HockeyPuck(200.0, 300.0, 900.0, 300.0)
        val knocks = HockeyKnocks()
        while (knocks.wall == 0.0) puck.step(null, null, rink, step, knocks)
        assertEquals(1, knocks.side)
        // What is lost is lost across the wall and never along it.
        assertEquals(900.0 / 300 * HockeyNumbers.own.glass.wall, -puck.dx / puck.dy, 0.03)
    }

    @Test
    fun aMalletStaysInItsOwnHalf_andInsideTheWall() {
        val dice = HockeyDice(5)
        val wall = HockeyWall()
        repeat(2000) {
            val x = dice.next() * 900 - 250
            val y = dice.next() * 1200 - 200
            for (side in HockeySide.entries) {
                rink.keep(x, y, side, wall)
                rink.wall(wall.atX, wall.atY, wall)
                assertTrue(wall.out + HockeyMallet.RADIUS <= 0.6)
                val over = (wall.atY - rink.middleY) * if (side == HockeySide.NEAR) 1 else -1
                assertTrue(over >= HockeyMallet.RADIUS, "over the line")
            }
        }
    }
}
