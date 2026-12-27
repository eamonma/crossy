package crossy.floor

import kotlin.math.PI
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** A puzzle taken up into the crystal: how it rises, turns, is pressed until it gives, and goes home. The twin of
 *  iOS FloorHeldTests. */
class FloorHeldTests {
    private val half = PI.toFloat()

    private fun held(slab: Int = 2, opens: Boolean = true) = Floors.world().apply {
        canOpen = List(4) { opens }
        runOut()
        takeUp(slab)
        run(2f)
    }
    private val FloorWorld.middle get() = hand.middle

    @Test
    fun `pressed, the puzzle comes up into the crystal, and fills the hand`() {
        val world = held()
        assertEquals(2, world.held?.slab)
        assertNear(1f, world.held!!.up, 0.01f)
        val pose = world.crystalPose
        val seen = world.camera.see(pose.at + pose.turn.act(V3(0f, 0f, 0.46f)) * pose.size, world.frame)
        assertNear(world.hand.middle.x, seen.at.x, 3f)
        assertNear(world.hand.middle.y, seen.at.y, 3f)
        assertNear(world.hand.radius, pose.size * seen.scale, world.hand.radius * 0.06f)
        assertTrue(world.hand.radius < 220)
    }

    @Test
    fun `in the hand at rest, nothing is drawn`() {
        val world = held()
        assertTrue(world.runOut())
        assertNotNull(world.held)
    }

    @Test
    fun `it goes there first, over the floor`() {
        val world = Floors.world()
        world.runOut()
        world.takeUp(1)
        world.run(0.1f)
        assertNull(world.held)
        assertTrue(world.isUp(1), "it is the one that is on its way up")
        world.run(1.5f)
        assertEquals(1, world.held?.slab)
    }

    @Test
    fun `drawn across, it turns with the finger, and goes over past halfway`() {
        val world = held()
        assertTrue(world.pressHand(world.middle))
        world.turnHand(V2(world.hand.radius * 0.4f, 0f))
        assertTrue(world.held!!.turn > 0.3f)
        world.letGoHand(V2.ZERO, wasTap = false)
        world.run(3f)
        assertNear(0f, world.held!!.turn, 0.02f, "not far enough, so it comes back")
        world.pressHand(world.middle)
        world.turnHand(V2(world.hand.radius * 1.1f, 0f))
        world.letGoHand(V2.ZERO, wasTap = false)
        world.run(3f)
        assertNear(half, world.held!!.turn, 0.02f)
        assertTrue(world.held!!.isOver)
        // And a press brings it round again.
        world.pressHand(world.middle)
        world.letGoHand(V2.ZERO, wasTap = true)
        world.run(3f)
        assertNear(0f, world.held!!.turn, 0.02f)
        assertNull(world.takeOpened())
    }

    @Test
    fun `drawn the other way, the squares come off again, and all come back`() {
        val world = held()
        world.pressHand(world.middle)
        world.turnHand(V2(-world.hand.radius * 0.55f, 0f))
        world.run(0.4f)
        assertTrue(world.held!!.along in 0.2f..0.8f)
        assertTrue(world.held!!.settled < 0.1f)
        world.letGoHand(V2.ZERO, wasTap = false)
        world.run(4f)
        assertEquals(1f, world.held!!.along)
        assertNear(1f, world.held!!.settled, 0.01f)
        assertNear(0f, world.held!!.turn, 0.02f)
    }

    @Test
    fun `only a press that is kept up opens the room`() {
        val world = held()
        world.pressHand(world.middle)
        world.run(0.2f)
        world.letGoHand(V2.ZERO, wasTap = true)
        world.run(2f)
        assertNull(world.takeOpened())
        world.pressHand(world.middle)
        world.run(1.6f)
        assertEquals(2, world.takeOpened())
        assertNull(world.takeOpened(), "once")
        world.comeBack()
        world.run(1.5f)
        assertEquals(2, world.held?.slab, "back from the room it is still in the hand")
        assertEquals(0f, world.held!!.through)
    }

    @Test
    fun `two fingers coming apart go in, and together put it back`() {
        val world = held()
        world.pinchHand(1.3f)
        world.run(0.5f)
        assertNull(world.takeOpened())
        assertTrue(world.held!!.effort > 0.3f)
        world.pinchHand(1.8f)
        world.run(1f)
        assertEquals(2, world.takeOpened())
        val other = held()
        other.pinchHand(0.7f)
        other.run(2f)
        assertNull(other.held)
    }

    @Test
    fun `a room the reader has no seat in does not give`() {
        val world = held(opens = false)
        world.pressHand(world.middle)
        val told = world.run(3f)
        assertNull(world.takeOpened())
        assertTrue(world.held!!.effort < 0.5f)
        assertEquals(1, told.count { it == FloorTold.Stuck })
    }

    @Test
    fun `pressed beside it, it goes home, and lands once`() {
        val world = held()
        assertFalse(world.pressHand(V2(4f, 4f)))
        world.letGoHand(V2.ZERO, wasTap = true)
        val told = world.run(2f)
        assertNull(world.held)
        assertEquals(1, told.count { it is FloorTold.Lands })
        assertTrue(world.crystal.at.far(world.plan.slabs[2].middle) < 0.02f)
        assertTrue(world.runOut())
    }

    @Test
    fun `an animal on it steps off, and goes back when it is down`() {
        val home = Floors.few.slabs[2].middle + V2(0.2f, 0.1f)
        val world = Floors.world(animals = listOf(FloorWorld.Standing("closer", 2, home)))
        world.runOut()
        world.takeUp(2)
        world.run(3f)
        assertNull(world.rider)
        assertNotEquals(2, world.plan.slab(world.herd[0].at))
        world.putBack()
        world.run(1f)
        // It waits for the crystal to be off its place.
        world.sitDown()
        world.run(6f)
        assertTrue(world.herd[0].at.far(home) < 0.02f)
    }

    @Test
    fun `with less motion it is up and turned with no swing`() {
        val world = Floors.world()
        world.isCalm = true
        world.runOut()
        world.takeUp(2)
        var most = 0f
        repeat(240) {
            world.step(1f / 120)
            most = maxOf(most, world.held?.up ?: 0f)
        }
        assertTrue(most <= 1.001f)
        world.turnOver()
        world.run(2f)
        assertNear(half, world.held!!.turn, 0.02f)
    }

    /** Its back has a sheen to be played with, so a finger goes on past it, and tips it either way. */
    @Test
    fun `a finger turns it so far past its back and no further, and it comes home to that`() {
        val world = held()
        world.turnOver()
        world.run(3f)
        world.pressHand(world.middle)
        world.turnHand(V2(5000f, 5000f))
        assertNear(half + Floors.turns.past, world.held!!.turn, 1e-5f)
        assertNear(Floors.turns.tips, world.held!!.tipped, 1e-5f)
        world.letGoHand(V2.ZERO, wasTap = false)
        assertTrue(world.runOut())
        assertNear(half, world.held!!.turn, 1e-5f)
        assertNear(0f, world.held!!.tipped, 1e-5f)
    }

    // It has another side

    private class Rise(val world: FloorWorld, val turns: List<Float>, val up: List<Float>)

    /** Taken up, from the first frame it is held: how it is turned in each, until it is still. */
    private fun rise(isCalm: Boolean = false): Rise {
        val world = Floors.world()
        world.isCalm = isCalm
        world.runOut()
        world.takeUp(2)
        while (world.held == null) world.step(1f / 120)
        val turns = ArrayList<Float>()
        val up = ArrayList<Float>()
        while (turns.size < 1200 && world.step(1f / 120)) {
            turns += world.held!!.turn
            up += world.held!!.up
        }
        return Rise(world, turns, up)
    }

    @Test
    fun `as it comes up it swings sixteen degrees past flat and settles, as part of that`() {
        val rise = rise()
        val turns = rise.turns
        val degrees = 180 / half
        assertNear(16f, turns.max() * degrees, 0.5f)
        assertTrue(turns.min() * degrees > -2, "and hardly past flat again")
        assertTrue(rise.up[turns.indexOfFirst { it > 0.01f }] < 0.9f, "before it has arrived")
        assertNear(0.24f, turns.indexOf(turns.max()) / 120f, 0.02f)
        // It was still 0.56 seconds after it left its place before it swung.
        assertTrue(turns.size / 120f <= 0.56f + 0.5f, "${turns.size / 120f}")
        assertTrue(turns.zipWithNext().all { (a, b) -> kotlin.math.abs(b - a) < 0.06f }, "no jump")
    }

    @Test
    fun `it swings every time`() {
        val world = rise().world
        repeat(2) {
            world.putBack()
            world.runOut()
            world.takeUp(2)
            var most = 0f
            for (i in 0 until 600) {
                if (!world.step(1f / 120)) break
                most = maxOf(most, world.held?.turn ?: 0f)
            }
            assertTrue(most > 0.25f)
        }
    }

    @Test
    fun `a finger takes it over wherever it is`() {
        for (frames in listOf(4, 12, 24, 36, 60)) {
            val world = Floors.world()
            world.runOut()
            world.takeUp(2)
            while (world.held == null) world.step(1f / 120)
            repeat(frames) { world.step(1f / 120) }
            val was = world.held!!.turn
            assertTrue(world.pressHand(world.middle))
            world.turnHand(V2.ZERO)
            repeat(60) {
                world.step(1f / 120)
                assertNear(was, world.held!!.turn, 1e-5f)
            }
            world.turnHand(V2(world.hand.radius * 0.3f, 0f))
            assertNear(was + 0.3f / 0.92f, world.held!!.turn, 0.01f)
        }
    }

    @Test
    fun `with less motion it does not swing`() = assertTrue(rise(isCalm = true).turns.all { it == 0f })
}
