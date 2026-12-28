package crossy.floor

import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.max
import kotlin.math.sqrt
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** From the hand back to its place: one movement, by one clock (design/crews/PUZZLE-IN-HAND.md, "Home to the floor"). The
 *  twin of what iOS FloorHeldTests has of that. */
class FloorHomeTests {
    private fun held(slab: Int = 2) = Floors.world().apply {
        canOpen = List(4) { true }
        runOut()
        takeUp(slab)
        run(2f)
    }
    private fun back(slab: Int = 2) = held(slab).apply {
        turnOver()
        run(3f)
    }

    /** What is seen of the puzzle: where its middle is on the screen, how wide it is there, how far off flat it lies, and how
     *  dark its shade is. */
    private class Seen(val at: V2, val wide: Float, val level: Float, val shade: Float)
    private fun FloorWorld.seen(slab: Int): Seen {
        val one = lying(slab)
        val half = plan.slabs[slab].size.let { max(it.x, it.y) } / 2 * one.size
        val (a, b) = listOf(-half, half).map { camera.see(one.at + one.turn.act(V3(it, 0f, 0f)), frame).at }
        return Seen((a + b) / 2f, a.far(b), acos(one.turn.act(Z).z.coerceIn(-1f, 1f)), one.shade)
    }

    private class Way(val seen: List<Seen>, val lands: Int, val frames: Int)

    /** From being put back until a moment after it is down. */
    private fun FloorWorld.home(slab: Int): Way {
        val all = arrayListOf(seen(slab))
        var lands = 0
        var frames = 0
        putBack()
        for (frame in 0 until 400) {
            step(1f / 120)
            lands += takeTold().count { it is FloorTold.Lands }
            all += seen(slab)
            if (held != null) frames = frame + 1 else if (frame > frames + 30) break
        }
        return Way(all, lands, frames)
    }

    /** No step anywhere, and least of all at the end: each thing slows to a stand where it was before it was taken up. */
    @Test
    fun `put back, it is one movement, from its front and from its back`() {
        for (slab in 0 until 4) for (isBack in listOf(false, true)) {
            val world = if (isBack) back(slab) else held(slab)
            val way = world.home(slab)
            val all = way.seen
            val what = "$slab, ${if (isBack) "back" else "front"}"
            assertNull(world.held, what)
            assertTrue(way.frames / 120f in 0.4f..0.6f, "$what: ${way.frames / 120f} seconds")
            assertEquals(1, way.lands, what)
            class Kind(val name: String, val step: Float, val end: Float, val of: (Seen) -> Float)
            for (kind in listOf(
                Kind("across", 12f, 0.45f) { it.at.x }, Kind("down", 12f, 0.45f) { it.at.y }, Kind("wide", 45f, 0.45f) { it.wide },
                Kind("level", 0.2f, 0.01f) { it.level }, Kind("shade", 0.2f, 0.03f) { it.shade },
            )) {
                val speeds = all.zipWithNext { a, b -> kind.of(b) - kind.of(a) }
                val jerks = speeds.zipWithNext { a, b -> abs(b - a) }
                assertTrue(speeds.maxOf(::abs) < kind.step, "$what: ${kind.name} goes ${speeds.maxOf(::abs)} at once")
                assertTrue(jerks.max() < kind.step * 0.45f, "$what: ${kind.name} goes evenly, and not ${jerks.max()}")
                assertTrue(speeds.drop(way.frames - 3).maxOf(::abs) < kind.end, "$what: ${kind.name} comes to a stand")
            }
            if (!isBack) {
                // Smaller, or larger, and never first the one and then the other.
                val far = all.last().wide - all.first().wide
                for ((one, next) in all.zipWithNext()) assertTrue((next.wide - one.wide) * far > -0.4f * abs(far), "$what: one way")
            }
            assertTrue(world.runOut(), what)
            assertTrue(all.last().level < 0.02f)
        }
    }

    /** The puzzles round it do not rock, and it is felt and heard softly, before the last hair of the way. */
    @Test
    fun `it touches softly, once, just over its place`() {
        val world = held()
        world.takeTold()
        world.putBack()
        while (world.held != null) {
            world.step(1f / 120)
            val lands = world.takeTold().filterIsInstance<FloorTold.Lands>().ifEmpty { null } ?: continue
            assertEquals(listOf(FloorTold.Lands(0.1f)), lands)
            assertNotNull(world.held)
            assertTrue(world.held!!.up < 0.012f)
        }
        assertTrue(world.rocking.none { it.isMoving })
    }

    /** From its back it is flat before it is down, and never through the floor. */
    @Test
    fun `from its back it is flat before it is down`() {
        val world = back()
        world.putBack()
        while (world.held != null) {
            val pose = world.crystalPose
            val up = pose.turn.act(Z).z
            assertTrue(pose.at.z - sqrt(max(0f, 1 - up * up)) * pose.size > -0.02f, "at ${world.held!!.up}")
            world.step(1f / 120)
        }
    }

    @Test
    fun `put back, it starts from the speed the hand left it with`() {
        val world = held()
        world.pressHand(world.hand.middle)
        world.turnHand(V2(40f, 60f))
        world.letGoHand(V2(400f, 500f), wasTap = false)
        fun lies() = world.held!!.let { V2(it.turn, it.tipped) }
        world.step(1f / 240)
        val before = lies()
        world.step(1f / 240)
        val was = lies() - before
        world.putBack()
        val from = lies()
        world.step(1f / 240)
        val now = lies() - from
        assertNear(was.x, now.x, abs(was.x) * 0.25f)
        assertNear(was.y, now.y, abs(was.y) * 0.25f)
    }

    /** With some of its squares off, or given under two fingers, it is whole and as large as ever when it is down. */
    @Test
    fun `put back, its squares and its size are home before it is`() {
        val world = held()
        world.pressHand(world.hand.middle)
        world.turnHand(V2(-world.hand.radius * 0.8f, 0f))
        world.run(0.5f)
        assertTrue(world.held!!.along < 0.4f)
        world.letGoHand(V2.ZERO, wasTap = false)
        var along = world.held!!.along
        var settled = world.held!!.settled
        world.putBack()
        while (true) {
            val now = world.held ?: break
            assertTrue(now.along >= along - 1e-5f)
            assertTrue(now.settled - settled < 0.06f)
            along = now.along
            settled = now.settled
            world.step(1f / 120)
        }
        assertNear(1f, along, 0.01f)
        assertNear(1f, settled, 0.01f)

        val given = held()
        given.pinchHand(1.4f)
        given.run(0.1f)
        val radius = given.hand.radius
        given.putBack()
        assertNear(radius, given.hand.radius, 0.01f, "it does not shrink at once")
    }

    @Test
    fun `taken up again halfway, it turns round there`() {
        for (frames in listOf(6, 20, 40, 50)) {
            val world = if (frames == 40) back() else held()
            world.putBack()
            repeat(frames) { world.step(1f / 120) }
            val up = world.held!!.up
            val was = world.seen(2)
            world.takeUp(2)
            world.step(1f / 120)
            assertNear(up, world.held!!.up, 0.08f)
            assertTrue(abs(world.seen(2).wide - was.wide) < 45)
            world.run(3f)
            assertNear(1f, world.held!!.up, 0.01f)
            assertNear(0f, world.held!!.turn, 0.02f)
            assertFalse(world.held!!.isReleased)
            world.putBack()
            world.run(2f)
            assertNull(world.held)
        }
    }

    /** A finger may catch it on its way down. */
    @Test
    fun `on its way down a finger on it is on it, and one beside it is not`() {
        val world = held()
        assertFalse(world.isFalling(world.hand.middle), "it is in the hand")
        world.putBack()
        for (frames in listOf(10, 25)) {
            repeat(frames) { world.step(1f / 120) }
            val seen = world.seen(2)
            assertTrue(world.isFalling(seen.at))
            assertFalse(world.isFalling(seen.at + V2(seen.wide * 1.2f, 0f)))
        }
        world.run(2f)
        assertFalse(world.isFalling(world.onScreen(world.crystal.at)))
    }

    @Test
    fun `with less motion it comes home with no swing, flat and once`() {
        val world = held()
        world.isCalm = true
        world.turnOver()
        world.run(3f)
        world.putBack()
        var up = world.held!!.up
        var turn = abs(world.held!!.turn)
        var lands = 0
        while (true) {
            val now = world.held ?: break
            assertTrue(now.up <= up + 1e-5f && abs(now.turn) <= turn + 1e-5f)
            up = now.up
            turn = abs(now.turn)
            world.step(1f / 120)
            lands += world.takeTold().count { it is FloorTold.Lands }
        }
        assertEquals(1, lands)
        assertTrue(turn < 0.02f)
        assertTrue(world.runOut())
    }

    /** It is the same thing in the glass as on the floor, taken up as well as put back. */
    @Test
    fun `taken up, it leaves its place with no step`() {
        for (slab in 0 until 4) {
            val world = Floors.world()
            world.runOut()
            world.takeUp(slab)
            while (world.held == null) world.step(1f / 120)
            var last = world.seen(slab)
            val laid = world.plan.slabs[slab].size.let { max(it.x, it.y) } * world.camera.scale
            assertNear(laid, last.wide, laid * 0.15f)
            repeat(12) {
                world.step(1f / 120)
                val now = world.seen(slab)
                assertTrue(abs(now.wide - last.wide) < 30, "$slab")
                last = now
            }
        }
    }
}
