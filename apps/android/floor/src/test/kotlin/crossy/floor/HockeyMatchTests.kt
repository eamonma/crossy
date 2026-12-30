package crossy.floor

import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private const val FRAME = 1.0 / 120

/** The rules, and time as it is drawn: first to five, whoever let it in serves, and nothing on a clock. The twin of iOS
 *  HockeyMatchTests by name. */
class HockeyMatchTests {
    private fun match(style: HockeyStyle = HockeyStyle.STEADY, seed: Int = 7) = HockeyMatch(HockeyRink(), style, seed)

    /** The glass is sent into a goal by hand. */
    private fun score(side: HockeySide, match: HockeyMatch) {
        val isFar = side == HockeySide.FAR
        match.start(216.0, if (isFar) 30.0 else 806.0, 0.0, if (isFar) -1500.0 else 1500.0)
        repeat(12) { match.advance(FRAME) }
    }
    private fun half(match: HockeyMatch) = if (match.puck.y > match.rink.middleY) HockeySide.NEAR else HockeySide.FAR

    @Test
    fun nothingMovesUntilTheReaderServes_andThenNothingIsDrawn() {
        val match = match()
        var frames = 0
        while (match.advance(FRAME) && frames < 1200) frames++
        assertTrue(frames < 400, "it comes to rest, and asks for no more frames")
        assertTrue(match.isWaiting)
        repeat(120 * 20) { assertFalse(match.advance(FRAME)) }
        assertEquals(HockeyScore(), match.score, "nobody waits too long: there is no clock on a serve")
    }

    @Test
    fun aHitServes_andTheGlassIsOff() {
        val match = match()
        match.place(match.puck.x, match.puck.y + 90)
        for (k in 0 until 12) {
            match.point(match.puck.x, match.puck.y + 90 - k * 9)
            match.advance(FRAME)
        }
        assertFalse(match.isWaiting)
        assertTrue(match.puck.dy < -200)
        assertTrue(match.takeEvents().any { it is HockeyEvent.Hit && it.by == HockeySide.NEAR })
    }

    @Test
    fun theMalletIsExactlyWhereTheFingerPutsIt() {
        val match = match()
        for (k in 0 until 60) {
            val x = 120 + k * 2.0
            val y = 640.0 - k
            match.point(x, y)
            match.advance(FRAME)
            assertEquals(x, match.shown.mineX, 1e-9)
            assertEquals(y, match.shown.mineY, 1e-9)
        }
    }

    /** A screen tells of a finger several times in a frame. All of that is gone along, and not only where it ended. */
    @Test
    fun aFastFingerIsFollowedAllTheWay_andNotOnlyToWhereItIsAtTheEndOfAFrame() {
        fun swing(isWhole: Boolean): HockeyMatch {
            val match = match()
            match.start(216.0, 600.0, 0.0, 0.0)
            match.place(120.0, 700.0)
            match.advance(FRAME)
            // Round behind the glass and up through it, and back down beside it, inside one frame of a slow screen.
            val way = listOf(150.0 to 690.0, 216.0 to 680.0, 216.0 to 640.0, 216.0 to 610.0, 280.0 to 640.0, 300.0 to 700.0)
            for ((i, at) in way.withIndex()) if (isWhole || i == way.lastIndex) match.point(at.first, at.second, time = 10 + (i + 1) * 0.005)
            match.advance(0.033)
            assertEquals(300.0, match.shown.mineX, 1e-9, "and it is where the finger is")
            assertEquals(700.0, match.shown.mineY, 1e-9)
            return match
        }
        assertTrue(swing(isWhole = true).puck.dy < -200, "it was hit on the way")
        assertEquals(0.0, swing(isWhole = false).puck.dy)
    }

    @Test
    fun whoeverLetItInServes() {
        for (side in HockeySide.entries) {
            val match = match()
            score(side, match)
            assertEquals(HockeyScore(mine = if (side == HockeySide.FAR) 1 else 0, theirs = if (side == HockeySide.NEAR) 1 else 0), match.score)
            repeat(130) { match.advance(FRAME) }
            assertEquals(side, half(match))
        }
    }

    @Test
    fun firstToFive_andTheNextHitBeginsAgain() {
        val match = match()
        repeat(5) {
            assertNull(match.winner)
            score(HockeySide.FAR, match)
            repeat(120) { match.advance(FRAME) }
        }
        assertEquals(HockeySide.NEAR, match.winner)
        assertEquals(5, match.score.mine)
        assertEquals(HockeySide.NEAR, half(match))
        repeat(600) { match.advance(FRAME) }
        assertFalse(match.advance(FRAME), "over, and nothing moves")
        match.place(match.puck.x, match.puck.y + 80)
        for (k in 0 until 8) {
            match.point(match.puck.x, match.puck.y + 80 - k * 10)
            match.advance(FRAME)
        }
        assertNull(match.winner)
        assertEquals(HockeyScore(), match.score)
    }

    @Test
    fun sevenSecondsInOneHalf_andTheGlassGoesOver() {
        val match = match()
        match.start(60.0, 600.0, 3.0, 0.0)
        repeat((6.8 * 120).toInt()) { match.advance(FRAME) }
        assertEquals(HockeySide.NEAR, half(match))
        repeat((1.25 * 120).toInt()) { match.advance(FRAME) }
        assertEquals(HockeySide.FAR, half(match))
        assertEquals(HockeyScore(), match.score)
    }

    @Test
    fun drawnBetweenTwoSteps_itNeverGoesBack_atAnyRate() {
        for (rate in listOf(120.0, 90.0, 60.0, 37.0)) {
            val match = match()
            match.start(200.0, 560.0, 0.0, -600.0)
            // What is drawn is a step behind, from the second frame on.
            match.advance(1 / rate)
            var was = match.shown.glassY
            var least = Double.MAX_VALUE
            var most = 0.0
            repeat((rate * 0.4).toInt()) {
                match.advance(1 / rate)
                val now = match.shown.glassY
                least = min(least, was - now)
                most = max(most, was - now)
                was = now
            }
            // Even steps are what is seen as smooth: what is left is only the glass slowing.
            assertTrue(least > 600 / rate * 0.8, "$rate")
            assertTrue(most < 600 / rate * 1.01, "$rate")
        }
    }

    /** A phone that draws 60 frames plays the same game as one that draws 120. */
    @Test
    fun theSameGameIsPlayed_howeverManyFramesAreDrawn() {
        fun play(rate: Int): Pair<HockeyScore, Double> {
            val match = match(HockeyStyle.ATTACKER, seed = 21)
            match.start(216.0, 500.0, 90.0, -900.0)
            repeat(rate * 5) { match.advance(1.0 / rate) }
            return match.score to match.puck.y
        }
        val (score, y) = play(120)
        for (rate in listOf(60, 80)) play(rate).let {
            assertEquals(score, it.first, "$rate")
            assertEquals(y, it.second, 1e-6, "$rate")
        }
    }

    @Test
    fun byAFranticHand_itIsNeverInsideAMalletOrAWall_norStuck() {
        val fastest = HockeyNumbers.own.glass.fastest
        val room = HockeyPuck.RADIUS + HockeyMallet.RADIUS
        for (style in HockeyStyle.entries) {
            val match = match(style, seed = 11)
            val dice = HockeyDice(11)
            var still = 0.0
            var longest = 0.0
            var x = match.shown.glassX
            var y = match.shown.glassY
            for (k in 0 until 120 * 240) {
                val p = match.puck
                if (k % 3 == 0) match.point(p.x + (dice.next() - 0.5) * 70, p.y + (dice.next() - 0.5) * 90)
                match.advance(FRAME)
                if (match.isBetween || match.puck.goal != null) continue
                val q = match.puck
                assertTrue(match.rink.holds(q.x, q.y))
                // The step that brings it over the line is the other half's, which knows nothing of this mallet. It is put right
                // by the next one, and is never drawn.
                assertTrue(long(q.x - match.mine.x, q.y - match.mine.y) > room - fastest * match.rink.pace * HockeyRink.STEP)
                val shown = match.shown
                assertTrue(long(shown.glassX - shown.mineX, shown.glassY - shown.mineY) > room - 0.4)
                assertTrue(long(q.dx, q.dy) <= fastest * match.rink.pace + 1)
                still = if (long(shown.glassX - x, shown.glassY - y) < 0.03 && !match.isWaiting) still + FRAME else 0.0
                longest = max(longest, still)
                x = shown.glassX
                y = shown.glassY
            }
            assertTrue(longest < 7.5)
        }
    }

    @Test
    fun withNoHandOnThePhone_itStopsUntilThereIsOne() {
        val match = match()
        match.start(200.0, 200.0, 0.0, -700.0)
        match.isHandDown = false
        var seconds = 0.0
        while (match.advance(FRAME) && seconds < 60) seconds += FRAME
        assertTrue(seconds < HockeyNumbers.own.match.rests + 0.1)
        match.isHandDown = true
        assertTrue(match.advance(FRAME))
    }

    // One value, and two halves

    @Test
    fun whatCrossesTheLineIsOneSmallValue_andWhoeverOwnsAGoalSaysWhetherItWentIn() {
        // Each works out its own half, and is told nothing of the other but what crosses.
        val rink = HockeyRink()
        val near = HockeyHalf(HockeySide.NEAR, rink)
        val far = HockeyHalf(HockeySide.FAR, rink)
        near.put(150.0, 500.0, 200.0, -900.0)
        val mine = HockeyMallet(200.0, 700.0)
        val theirs = HockeyMallet(330.0, 92.0)
        val knocks = HockeyKnocks()
        val crossed = ArrayList<String>()
        for (k in 0 until 240 * 8) {
            if (far.hasPuck && far.puck.goal != null) break
            val crossing = HockeyCrossing()
            fun sent() = Json.encodeToString(crossing).also { crossed += it }.let { Json.decodeFromString<HockeyCrossing>(it) }
            if (near.step(mine, HockeyRink.STEP, k.toDouble(), knocks, crossing)) {
                assertFalse(near.hasPuck)
                far.take(sent())
            } else if (far.step(theirs, HockeyRink.STEP, k.toDouble(), knocks, crossing)) {
                near.take(sent())
            }
        }
        assertTrue(crossed.isNotEmpty())
        assertTrue(crossed[0].length < 200, crossed[0])
        assertNotEquals(HockeySide.FAR, near.puck.goal.takeIf { near.hasPuck }, "never decided from the other end")
    }

    private fun HockeyMatch.playOn(from: Int, to: Int) {
        for (k in from until to) {
            point(200 + 110 * sin(k / 31.0), 620 - 70 * sin(k / 23.0))
            advance(FRAME)
        }
    }

    @Test
    fun aMatchThatIsStopped_goesOnExactlyAsItWouldHave_evenWrittenDown() {
        for (style in HockeyStyle.entries) {
            val match = match(style, seed = 5)
            match.playOn(0, 1700)
            val again = HockeyKept.read(HockeyKept("crew", at = 0.0, HockeyStopped(kind = null, match)).written())!!.match.match
            match.stop()
            match.isHandDown = false
            assertFalse(match.advance(FRAME), "a call has come")
            match.isHandDown = true
            match.playOn(1700, 4100)
            again.playOn(1700, 4100)
            assertEquals(match.shown, again.shown)
            assertEquals(match.score, again.score)
        }
    }

    @Test
    fun anotherAnimalHasTheFarEnd_inAMatchOfItsOwn_andNeverInTheMiddleOfAPoint() {
        val match = match()
        score(HockeySide.FAR, match)
        assertTrue(match.canSeat)
        val at = match.shown.theirsX to match.shown.theirsY
        assertTrue(match.seat(HockeyStyle.KEEPER))
        assertEquals(at, match.shown.theirsX to match.shown.theirsY, "the mallet stays where it was")
        assertEquals(HockeyScore(), match.score)
        assertFalse(match.hasBegun)
        repeat(130) { match.advance(FRAME) }
        assertTrue(match.isWaiting, "the reader serves")
        assertEquals(HockeySide.NEAR, half(match))
        match.start(216.0, 200.0, 0.0, 400.0)
        assertFalse(match.canSeat)
        assertFalse(match.seat(HockeyStyle.BANKER))
    }

    /** A frame of it leaves nothing behind to be cleared away, whoever plays. */
    @Test
    fun aFrameMakesNoGarbage() {
        val threads = java.lang.management.ManagementFactory.getThreadMXBean() as com.sun.management.ThreadMXBean
        val id = Thread.currentThread().threadId()
        for (style in HockeyStyle.entries) {
            val match = match(style, seed = 3)
            fun play(frames: Int) {
                for (k in 0 until frames) {
                    match.point(match.puck.x, max(500.0, match.puck.y + 60 - k % 20 * 3), time = k * FRAME)
                    match.advance(FRAME)
                    match.clearEvents()
                }
            }
            play(20_000)
            val before = threads.getThreadAllocatedBytes(id)
            play(6_000)
            val each = (threads.getThreadAllocatedBytes(id) - before) / 6_000.0
            // What is hit is told of, a few times a second. Nothing else is made.
            assertTrue(each < 8, "$style: $each bytes a frame")
        }
    }
}
