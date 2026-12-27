package crossy.floor

import kotlin.math.IEEErem
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The table turned back in time, twelve puzzles to a turn, and forward to today again by itself. The one thing on the
 *  screen that answers a turning finger at once is the table's own angle. */
class FloorTurningTests {
    private val whole = (2 * PI).toFloat()

    private fun FloorTurning.far(by: Float) {
        take(0f)
        for (i in 1..200) drag((by * i / 200).IEEErem(whole))
    }
    private fun FloorTurning.settle(seconds: Float = 12f): Float {
        var time = 0f
        while (time < seconds && step(1f / 120, isCalm = false)) time += 1f / 120
        return time
    }

    @Test
    fun `a whole turn to the left is twelve puzzles back`() {
        val turning = FloorTurning(30)
        turning.far(-whole)
        assertNear(18f, turning.exact, 0.05f)
        assertEquals(18, turning.shown)
    }

    @Test
    fun `past today and before the first, it leans and goes no further`() {
        val turning = FloorTurning(5)
        turning.far(4f)
        assertEquals(5, turning.shown)
        assertTrue(turning.turn < 0.6f)
        turning.letGo(0f)
        turning.far(-9f)
        assertEquals(0, turning.shown)
    }

    /** A puzzle is there or not, with some give in between, so that a finger that rests between two moves neither. */
    @Test
    fun `a puzzle goes late and comes back late`() {
        val turning = FloorTurning(30)
        val one = whole / 12
        turning.take(0f)
        turning.drag(-one * 0.6f)
        assertEquals(30, turning.shown)
        turning.drag(-one * 0.7f)
        assertEquals(29, turning.shown)
        turning.drag(-one * 0.4f)
        assertEquals(29, turning.shown)
        turning.drag(-one * 0.3f)
        assertEquals(30, turning.shown)
    }

    @Test
    fun `let go, it waits a moment, and winds forward to today in one sweep`() {
        val turning = FloorTurning(30)
        turning.far(-3f)
        turning.letGo(0f)
        repeat(60) { turning.step(1f / 120, isCalm = false) }
        assertNear(-3f, turning.turn, 1e-4f)
        val turns = ArrayList<Float>()
        var left = 1200
        while (left-- > 0 && turning.step(1f / 120, isCalm = false)) turns += turning.turn
        assertEquals(0f, turning.turn)
        assertEquals(30, turning.shown)
        // It never goes back, and it gathers speed once and loses it once.
        val by = turns.zipWithNext { a, b -> b - a }.dropWhile { it == 0f }
        assertTrue(by.all { it >= 0 })
        val most = by.indexOf(by.max())
        assertTrue(by.take(most).zipWithNext().all { (a, b) -> b >= a - 1e-4f })
        assertTrue(by.drop(most).zipWithNext().all { (a, b) -> b <= a + 1e-4f })
        assertTrue(by.size in 60..360, "neither a jump nor a wait: ${by.size}")
    }

    @Test
    fun `thrown, it runs on, slower and slower, down to nothing`() {
        val turning = FloorTurning(200)
        turning.take(0f)
        turning.drag(-0.5f)
        turning.letGo(-14f)
        val by = ArrayList<Float>()
        var was = turning.turn
        while (turning.step(1f / 120, isCalm = false) && turning.turn < was) {
            by += was - turning.turn
            was = turning.turn
        }
        assertTrue(was < -4, "$was")
        assertTrue(by.zipWithNext().all { (a, b) -> b <= a + 1e-5f })
        assertTrue(by.last() < 0.002f, "it does not stop all at once: ${by.last()}")
    }

    @Test
    fun `held by an adjustment, it stays until it is let go`() {
        val turning = FloorTurning(30)
        turning.hold(12)
        turning.settle(5f)
        assertEquals(12, turning.shown)
        assertFalse(turning.step(1f / 120, isCalm = false))
    }

    // On the floor

    /** A floor of so many dailies in rows, as wide as it is high. */
    private fun rows(count: Int): FloorPlan {
        val places = (1..200).flatMap { r -> (-r..r).flatMap { x -> listOf(x to -r, x to r) } + (-r + 1 until r).flatMap { y -> listOf(-r to y, r to y) } }
        return FloorPlan(places.take(count).mapIndexed { i, (x, y) -> FloorStone(i + 1, x * 19 - 7, y * 19 - 7, 15, 15) })
    }
    private val crews = listOf(1, 3, 8, 25, 200)

    private fun up(count: Int): FloorWorld = Floors.world(rows(count)).apply {
        runOut()
        raiseTable(true)
        run(2f)
    }

    /** The point of the screen where the rim is, this far round. */
    private fun FloorWorld.rim(angle: Float): V2 = onScreen(V2(cos(angle), sin(angle)) * (table.radius * 0.8f), high = table.top)

    /** The rule of it. The view used to fit itself to the puzzles left, which moved the table under the finger, which
     *  turned the table again. */
    @Test
    fun `under a finger going round, the table stays where it is and follows exactly`() {
        for (count in crews) {
            val world = up(count)
            val seen = world.tableSeen
            val camera = world.camera
            val speed = -2.2f
            val from = 1.2f
            world.takeTable(world.rim(from))
            // As far back as there is anything, and no further.
            val frames = minOf(240, (count / 12f * whole / 2.2f * 120).toInt())
            var was = 0f
            for (i in 1..frames) {
                val by = speed * i / 120
                world.turnTable(world.rim(from + by))
                world.step(1f / 120)
                assertTrue(world.tableSeen.middle.far(seen.middle) < 0.1f, "$count at $i: its middle moved ${world.tableSeen.middle.far(seen.middle)}")
                assertNear(seen.radius, world.tableSeen.radius, 0.1f, "$count at $i")
                assertNear(by, world.turning.turn, 0.002f, "$count at $i: what is under the finger")
                assertTrue(world.turning.turn < was, "$count at $i: it went back")
                assertEquals(camera, world.camera)
                was = world.turning.turn
            }
        }
    }

    @Test
    fun `under a finger held still but for a tremble, nothing changes`() {
        for (count in crews) {
            val world = up(count)
            val seen = world.tableSeen
            // Between two puzzles, where a tremble would once have had one of them come and go.
            val by = -whole / 12 * 0.5f
            world.takeTable(world.rim(1.2f))
            world.turnTable(world.rim(1.2f + by))
            world.run(1f)
            val shown = world.shown
            val here = world.here.toList()
            for (i in 0 until 240) {
                val off = V2(cos(i * 1.9f), sin(i * 2.7f)) * 0.5f
                world.turnTable(world.rim(1.2f + by) + off)
                world.step(1f / 120)
                assertEquals(shown, world.shown, "$count at $i")
                assertEquals(here, world.here.toList())
                assertEquals(emptyList<FloorTold>(), world.takeTold().filter { it == FloorTold.Night })
                assertTrue(world.tableSeen.middle.far(seen.middle) < 0.1f)
            }
        }
    }

    @Test
    fun `one tick for each puzzle that goes or comes, under a hand and thrown`() {
        for (count in crews) {
            val world = up(count)
            world.takeTold()
            var ticks = 0
            fun listen() {
                ticks += world.takeTold().count { it == FloorTold.Night }
            }
            world.takeTable(world.rim(1.2f))
            for (i in 1..240) {
                world.turnTable(world.rim(1.2f - 3f * i / 240))
                world.step(1f / 120)
                listen()
            }
            assertEquals(count - world.shown, ticks, "$count: by hand")
            assertTrue(ticks > 0)
            world.letGoTable(world.rim(-1.8f), V2(sin(1.8f), cos(1.8f)) * -1600f)
            var least = world.shown
            repeat(2400) {
                world.step(1f / 120)
                listen()
                least = minOf(least, world.shown)
            }
            assertEquals(count, world.shown)
            assertEquals((count - least) * 2, ticks, "$count: there and back")
        }
    }

    @Test
    fun `a puzzle that goes lifts away by itself, and settles by itself`() {
        val world = up(8)
        world.takeTable(world.rim(1.2f))
        world.turnTable(world.rim(1.2f - whole / 12 * 0.7f))
        world.step(1f / 120)
        assertEquals(7, world.shown)
        assertTrue(world.here[7] > 0.9f, "not all at once")
        world.run(0.15f)
        assertTrue(world.here[7] in 0.05f..0.95f)
        world.run(0.2f)
        assertEquals(0f, world.here[7])
        assertTrue(world.here.take(7).all { it == 1f })
        world.turnTable(world.rim(1.2f))
        world.run(0.35f)
        assertEquals(1f, world.here[7])
    }

    @Test
    fun `the floor is as it was then, and today again when it is let go`() {
        val world = Floors.world()
        world.runOut()
        world.turnBack(2)
        val told = world.run(3f)
        assertEquals(2, world.shown)
        assertEquals(listOf(1f, 1f, 0f, 0f), world.here.toList())
        assertEquals(2, told.count { it == FloorTold.Night })
        world.turnForward()
        assertTrue(world.runOut())
        assertEquals(listOf(1f, 1f, 1f, 1f), world.here.toList())
        assertEquals(4, world.shown)
    }

    @Test
    fun `a puzzle that is not there yet is not under the crystal or a finger`() {
        val world = Floors.world()
        world.runOut()
        world.turnBack(2)
        world.run(3f)
        assertNull(world.slab(world.plan.slabs[3].middle))
        assertEquals(1, world.slab(world.plan.slabs[1].middle))
    }

    /** Close up, the table would be off the screen or over all of it, so the whole floor is seen first. */
    @Test
    fun `close up, it shows all of the floor first, and only then turns`() {
        val world = Floors.world()
        world.runOut()
        world.look(world.whole.scale * 2, V2.ZERO, world.frame.size / 2f)
        assertTrue(world.isNear)
        world.takeTable(world.rim(1.2f))
        world.run(0.2f)
        world.turnTable(world.rim(0.9f))
        assertEquals(0f, world.turning.turn)
        world.run(1.2f)
        assertFalse(world.isNear)
        assertEquals(0f, world.turning.turn, "and what the finger did meanwhile is not made up for")
        val seen = world.tableSeen
        world.turnTable(world.rim(0.9f))
        val was = world.turning.turn
        world.turnTable(world.rim(0.6f))
        assertNear(-0.3f, world.turning.turn - was, 0.01f)
        world.run(0.2f)
        assertTrue(world.tableSeen.middle.far(seen.middle) < 0.1f)
    }

    /** Pressed in its place, the table comes up large enough to turn by its rim, the crystal still in its seat. */
    @Test
    fun `the table comes up to be turned, and goes down again`() {
        for (scale in listOf(26f, 80f, 150f)) {
            val world = Floors.world()
            world.camera = FloorCamera(V2.ZERO, scale)
            world.runOut()
            val was = world.table.radius * scale
            world.raiseTable(true)
            assertTrue(world.runOut())
            val now = world.table.radius * scale
            assertTrue(now > was * 1.04f)
            assertTrue(now > 84)
            assertTrue(now - world.crystalSize * scale > 30, "a rim to turn it by")
            world.raiseTable(false)
            world.runOut()
            assertNear(was, world.table.radius * scale, 0.1f)
        }
    }

    // It says that it turns

    @Test
    fun `coming in, the table is up for a moment, and goes down by itself`() {
        val world = Floors.world()
        world.arrive()
        world.run(1f)
        assertTrue(world.isRaised)
        assertTrue(world.runOut())
        assertFalse(world.isRaised)
        assertEquals(0f, world.turning.turn)
        world.isCalm = true
        world.arrive()
        assertFalse(world.isRaised)
    }

    @Test
    fun `the first times, it turns back a little by itself, the last puzzle lifts, and it swings home`() {
        val world = up(8)
        world.raiseTable(false)
        world.runOut()
        world.arrive(showsTurning = true)
        var least = 0f
        var fewest = 8
        repeat(720) {
            world.step(1f / 120)
            least = minOf(least, world.turning.turn)
            fewest = minOf(fewest, world.shown)
            if (world.turning.turn != 0f) assertTrue(world.isRaised, "the table is up for it")
        }
        assertTrue(least in -0.6f..-0.3f, "$least")
        assertEquals(7, fewest)
        assertEquals(8, world.shown)
        assertEquals(0f, world.turning.turn)
        assertFalse(world.isRaised)
        assertTrue(world.runOut())
    }

    @Test
    fun `never while a finger is down, and never with less motion`() {
        val touched = Floors.world()
        touched.runOut()
        touched.arrive(showsTurning = true)
        touched.run(0.4f)
        touched.touch()
        repeat(600) {
            touched.step(1f / 120)
            assertEquals(0f, touched.turning.turn)
        }
        val calm = Floors.world()
        calm.isCalm = true
        calm.arrive(showsTurning = true)
        repeat(600) {
            calm.step(1f / 120)
            assertEquals(0f, calm.turning.turn)
        }
    }

    // The animals

    @Test
    fun `an animal whose puzzle goes goes with it, and the rest stay`() {
        val world = Floors.world(
            animals = listOf(FloorWorld.Standing("closer", 3, V2(0f, 1.95f)), FloorWorld.Standing("sprinter", 0, V2(1.3f, 0f))),
        )
        world.runOut()
        world.takeTable(world.rim(1.2f))
        world.turnTable(world.rim(1.2f - whole / 12 * 0.8f))
        world.run(0.4f)
        assertEquals(listOf(0f, 1f), world.herd.map { it.here })
        assertEquals(V2(1.3f, 0f), world.herd[1].at)
        world.turnTable(world.rim(1.2f))
        world.run(0.6f)
        assertEquals(1f, world.herd[0].here)
        assertEquals(V2(0f, 1.95f), world.herd[0].at)
    }

    /** Nobody walks to another puzzle while the table turns. */
    @Test
    fun `who stands where is asked again only once the table has been still for a moment`() {
        val world = up(8)
        fun told(seconds: Float) = world.run(seconds).count { it == FloorTold.Stands }
        world.takeTable(world.rim(1.2f))
        for (i in 1..60) {
            world.turnTable(world.rim(1.2f - 2f * i / 60))
            assertEquals(0, told(1f / 60))
        }
        assertEquals(0, told(0.2f))
        assertEquals(1, told(1f))
        assertEquals(0, told(1f), "once")
        world.turnForward()
        assertEquals(1, told(8f), "and again when it is back in today")
        assertEquals(0, Floors.world().run(3f).count { it == FloorTold.Stands }, "and not for a table nobody turned")
    }

    @Test
    fun `animals stand where they stood then`() {
        val world = Floors.world(animals = listOf(FloorWorld.Standing("closer", 3, V2(1.3f, 0f))))
        world.runOut()
        world.stand(listOf(FloorWorld.Standing("closer", 1, V2(-1.3f, 0f))))
        world.run(5f)
        assertEquals(1, world.herd.size)
        assertTrue(world.herd[0].at.far(V2(-1.3f, 0f)) < 0.02f, "it walks there")
        world.stand(emptyList())
        world.run(2f)
        assertEquals(0, world.herd.size)
    }

    @Test
    fun `one that went with its puzzle comes up at its other one, and does not walk to it`() {
        val world = Floors.world(animals = listOf(FloorWorld.Standing("closer", 3, V2(0f, 1.95f))))
        world.runOut()
        world.turnBack(2)
        world.run(1f)
        world.stand(listOf(FloorWorld.Standing("closer", 1, V2(-1.3f, 0f))))
        world.step(1f / 120)
        assertEquals(V2(-1.3f, 0f), world.herd[0].at)
        assertTrue(world.herd[0].here < 0.3f)
        world.run(1f)
        assertEquals(1f, world.herd[0].here)
        assertTrue(abs(world.herd[0].at.x + 1.3f) < 1e-3f)
    }
}
