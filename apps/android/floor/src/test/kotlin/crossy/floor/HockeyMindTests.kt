package crossy.floor

import kotlin.math.sign
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Who plays the far end, and what can be learned about each. Where they go to the letter is vectors/air-hockey. The twin
 *  of iOS HockeyMindTests by name. */
class HockeyMindTests {
    private val rink = HockeyRink()
    private val step = HockeyRink.STEP
    private fun still(x: Double, y: Double) = HockeyPuck(x, y, 0.0, 0.0)

    @Test
    fun nobodyLeavesTheirHalf_orGoesFasterThanTheirOwnMost() {
        val wall = HockeyWall()
        for (style in HockeyStyle.entries) {
            val mind = HockeyMind(style, rink, 4)
            val dice = HockeyDice(8)
            val puck = still(rink.middleX, rink.middleY)
            var x = mind.mallet.x
            var y = mind.mallet.y
            for (k in 0 until 240 * 60) {
                if (k % 170 == 0) {
                    puck.x = 40 + dice.next() * 320
                    puck.y = rink.top + 40 + dice.next() * rink.halfLength * 1.8
                    puck.dx = (dice.next() - 0.5) * 3000
                    puck.dy = (dice.next() - 0.5) * 3000
                }
                mind.step(puck, step)
                rink.wall(mind.mallet.x, mind.mallet.y, wall)
                assertTrue(wall.out + HockeyMallet.RADIUS <= 0.6)
                assertTrue(mind.mallet.y < rink.middleY - HockeyMallet.RADIUS)
                assertTrue(long(mind.mallet.x - x, mind.mallet.y - y) / step < style.way.hard.most * rink.pace + 600)
                x = mind.mallet.x
                y = mind.mallet.y
            }
        }
    }

    @Test
    fun eachStandsWhereItsWayOfPlayingHasIt() {
        fun home(style: HockeyStyle): Double {
            val mind = HockeyMind(style, rink, 2)
            val away = still(216.0, 700.0)
            repeat(480) { mind.step(away, step) }
            return mind.mallet.y - rink.top
        }
        assertTrue(home(HockeyStyle.KEEPER) < home(HockeyStyle.STEADY))
        assertTrue(home(HockeyStyle.ATTACKER) > home(HockeyStyle.STEADY) + 50)
    }

    @Test
    fun theWallsOneLeansToTheSideItWillBankOff_soThatCanBeLearned() {
        for (seed in 1..40) {
            val mind = HockeyMind(HockeyStyle.BANKER, rink, seed)
            repeat(240) { mind.step(still(216.0, 700.0), step) }
            val leans = sign(mind.mallet.x - 216)
            repeat(60) { mind.step(still(216.0, 260.0), step) }
            assertEquals(leans, sign(mind.banks!!))
        }
    }

    @Test
    fun whileSomebodyIsToServe_itStandsStill_soNothingIsDrawn() {
        for (style in HockeyStyle.entries) {
            val mind = HockeyMind(style, rink, 3)
            var moves = true
            var steps = 0
            while (moves && steps++ < 240 * 4) moves = mind.wait(step)
            assertFalse(moves)
            val at = mind.mallet.x to mind.mallet.y
            assertFalse(mind.wait(step))
            assertEquals(at, mind.mallet.x to mind.mallet.y)
        }
    }

    // As packages/air-hockey has them (mind.test.ts).

    @Test
    fun oneThatTakesAnothersPlace_beginsWhereTheMalletIs() {
        val mallet = HockeyMind(HockeyStyle.KEEPER, rink, 3, x = 150.0, y = 200.0).mallet
        assertEquals(150.0 to 200.0, mallet.x to mallet.y)
    }

    @Test
    fun writtenDownAndRead_eachGoesOnAsItWouldHave() {
        val paper = Json { encodeDefaults = true }
        for (style in HockeyStyle.entries) {
            var glass = HockeyPuck(150.0, 500.0, 200.0, -900.0)
            fun play(mind: HockeyMind, steps: Int) = repeat(steps) {
                mind.step(glass, step)
                glass.step(mind.mallet, null, rink, step, HockeyKnocks())
            }
            val mind = HockeyMind(style, rink, 5)
            play(mind, 200)
            val written = paper.encodeToString(mind)
            val stood = paper.encodeToString(glass)
            play(mind, 700)
            val again = paper.decodeFromString<HockeyMind>(written)
            glass = paper.decodeFromString(stood)
            play(again, 700)
            assertEquals(paper.encodeToString(mind), paper.encodeToString(again), "$style")
        }
    }

    @Test
    fun everyAnimalHasAWayOfPlaying_andTheSameOneAlways() {
        assertEquals(HockeyStyle.KEEPER, HockeyStyle.of("closer"))
        assertEquals(HockeyStyle.ATTACKER, HockeyStyle.of("sprinter"))
        assertEquals(HockeyStyle.BANKER, HockeyStyle.of("can-opener"))
        assertEquals(HockeyStyle.STEADY, HockeyStyle.of("ice-breaker"))
        assertEquals(HockeyStyle.STEADY, HockeyStyle.of("not a kind this build knows"))
    }
}
