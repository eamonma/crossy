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

    private val crews = listOf(1, 3, 8, 25, 200)

    private fun up(count: Int): FloorWorld = Floors.world(Floors.crew(count)).apply {
        runOut()
        raiseTable(true)
        run(2f)
    }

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
                assertNear(by, world.turning.turn, 0.02f, "$count at $i: what is under the finger")
                if (i > 3) assertNear(speed / 120, world.turning.turn - was, 1e-3f, "$count at $i: as fast as the finger")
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
            val turn = world.turning.turn
            val here = world.here.toList()
            for (i in 0 until 240) {
                val off = V2(cos(i * 1.9f), sin(i * 2.7f)) * 0.35f
                world.turnTable(world.rim(1.2f + by) + off)
                world.step(1f / 120)
                assertNear(turn, world.turning.turn, 0.006f)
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
    fun `a puzzle goes by itself, and comes by itself`() {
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
        assertNear(-0.3f, world.turning.turn - was, 0.02f)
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
            assertTrue(now > 96)
            assertTrue(now - world.crystalSize * scale > 30, "a rim to turn it by")
            world.raiseTable(false)
            world.runOut()
            assertNear(was, world.table.radius * scale, 0.1f)
        }
    }

    // It says that it turns

    /** How the table is turned in each frame until nothing moves. */
    private fun FloorWorld.rests(): List<Float> = buildList {
        repeat(1800) {
            val goes = step(1f / 120)
            add(turning.turn)
            if (!goes) return@buildList
        }
    }

    /** Ten degrees and home in six tenths of a second, once everything else has come to rest, and nothing with it. */
    @Test
    fun `whoever is new sees the rim rock a little, and nothing else`() {
        for (count in crews) {
            val world = Floors.world(Floors.crew(count))
            world.arrive(hints = true)
            val camera = world.camera
            val radius = world.table.radius
            val turns = world.rests()
            val least = turns.min()
            assertNear(-10 * whole / 360, least, 0.002f)
            assertTrue(turns.max() <= 0)
            assertNear(0.6f, turns.count { it != 0f } / 120f, 0.03f)
            val begins = turns.indexOfFirst { it != 0f } / 120f
            assertTrue(begins in 1.85f..2.6f, "after the light has gone out over the floor, and a moment more: $begins")
            val peak = turns.indexOf(least)
            assertNear(0.42f * 0.6f, peak / 120f - begins, 0.02f)
            assertTrue(turns.take(peak).zipWithNext().all { (a, b) -> b <= a })
            assertTrue(turns.drop(peak).zipWithNext().all { (a, b) -> b >= a })
            assertEquals(0f, turns.last())
            assertFalse(FloorTold.Night in world.takeTold(), "no puzzle goes")
            assertEquals(count, world.shown)
            assertEquals(camera, world.camera)
            assertEquals(radius, world.table.radius)
            assertFalse(world.isRaised)
        }
    }

    @Test
    fun `the table does not come up for whoever comes`() {
        for (hints in listOf(false, true)) {
            val world = Floors.world(Floors.crew(8))
            val was = world.table.radius
            world.arrive(hints)
            repeat(1200) {
                world.step(1f / 120)
                assertNear(was, world.table.radius, 1e-4f)
                assertFalse(world.isRaised)
                if (!hints) assertEquals(0f, world.turning.turn)
            }
        }
    }

    @Test
    fun `the rim does not rock once a finger has been down, nor with less motion`() {
        val touched = Floors.world(Floors.crew(8))
        touched.arrive(hints = true)
        touched.run(0.4f)
        touched.touch()
        assertTrue(touched.rests().all { it == 0f })
        val calm = Floors.world(Floors.crew(8))
        calm.isCalm = true
        calm.arrive(hints = true)
        assertTrue(calm.rests().all { it == 0f })
    }

    /** Touched while it rocks it goes home from there, and the table still does not come up. Taken, it is the hand's. */
    @Test
    fun `the rim rocking gives way to a finger`() {
        fun rocking() = Floors.world(Floors.crew(8)).apply {
            arrive(hints = true)
            while (turning.turn > -0.12f) step(1f / 120)
        }
        val left = rocking()
        val radius = left.table.radius
        val turn = left.turning.turn
        left.touch()
        left.step(1f / 120)
        assertNear(turn, left.turning.turn, 0.02f, "no jump")
        assertEquals(0f, left.turnedBack, "a hint is no turning, and today is not marked for it")
        repeat(60) {
            left.step(1f / 120)
            assertNear(radius, left.table.radius, 1e-4f)
        }
        assertEquals(0f, left.turning.turn)

        val taken = rocking()
        val was = taken.turning.turn
        taken.takeTable(taken.rim(1.2f))
        taken.run(1f)
        assertEquals(was, taken.turning.turn)
        assertTrue(taken.table.radius > radius)
    }

    /** Across its middle an angle means nothing, and a finger that goes there throws it nowhere. */
    @Test
    fun `a finger across the middle does not spin it`() {
        val world = up(25)
        val from = world.rim(1.57f)
        val middle = world.tableSeen.middle
        world.takeTable(from)
        for (step in 0..60) {
            world.turnTable(from + (middle - from) * (step / 30f) + V2(1f, 0f))
            world.step(1f / 120)
        }
        assertTrue(abs(world.turning.turn) < 0.3f)
    }

    @Test
    fun `two fingers do not move the view while it is turned back`() {
        val world = up(8)
        world.turnBack(6)
        world.run(2f)
        val was = world.camera
        world.look(300f, V2.ZERO, V2.ZERO)
        assertEquals(was, world.camera)
    }

    // The animals

    @Test
    fun `an animal whose puzzle goes goes with it, and the rest stay`() {
        val world = Floors.world(
            animals = listOf(FloorWorld.Standing("closer", 3, V2(0f, 1.95f)), FloorWorld.Standing("sprinter", 0, V2(1.3f, 0f))),
        )
        world.raiseTable(true)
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
