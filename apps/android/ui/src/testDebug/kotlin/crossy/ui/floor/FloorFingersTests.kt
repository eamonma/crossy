package crossy.ui.floor

import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.bellSeen
import crossy.floor.hand
import crossy.floor.isUp
import crossy.floor.lying
import crossy.floor.setMonths
import crossy.floor.stand
import crossy.floor.takeUp
import crossy.floor.tableSeen
import crossy.ui.floor.FloorSight.Looking
import crossy.ui.GridGround
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

private object NoRink : FloorRink.Home {
    override val world = null
    override val sight = FloorSight()
    override fun wake() = Unit
    override fun wakeIn(seconds: Double) = Unit
}

/** What each finger on the floor takes hold of and does, as iOS FloorSurface has it. */
class FloorFingersTests {
    private val laid = FloorFixture.laid(25)
    private val world = FloorWorld(laid.plan, laid.puzzles.map { it?.tone(FloorLook(GridGround.STUDIO).people) }, laid.inHand).apply {
        frame = FloorFrame(V2(411f, 914f), top = 116f, left = 12f, bottom = 136f, right = 12f)
        stand(laid.standing())
        canOpen = laid.puzzles.map { it!!.opens }
        repeat(1200) { step(1f / 120) }
    }
    private val sight = FloorSight()
    private var threes = 0
    private var turned = 0
    private var time = 0.0
    private val fingers = FloorFingers(
        object : FloorFingers.Home {
            override val world get() = this@FloorFingersTests.world
            override val sight get() = this@FloorFingersTests.sight
            override fun homeOf(kind: String) = laid.standing().firstOrNull { it.kind == kind }?.slab
            override fun takeUp(index: Int) = world.takeUp(index)
            override fun setSound(on: Boolean) {
                sight.hasSound = on
            }
            override fun onTurned() {
                turned++
            }
            override fun onThree() {
                threes++
            }
            override val rink = FloorRink(NoRink)
            override fun onMallet() = error("no mallet is here")
            override fun later(seconds: Double, body: () -> Unit) = Unit
        },
    )

    private fun run(seconds: Double) {
        repeat((seconds * 120).toInt()) { world.step(1f / 120) }
        time += seconds
    }
    private fun tap(at: V2, long: Double = 0.1) {
        fingers.down(0, at, time)
        run(long)
        fingers.up(0, time)
    }

    /** From one point to another over so many seconds, a hundred and twenty times a second. */
    private fun slide(from: V2, to: V2, over: Double, finger: Int = 0, lift: Boolean = true) {
        fingers.down(finger, from, time)
        val n = (over * 120).toInt()
        for (i in 1..n) {
            run(1.0 / 120)
            fingers.move(finger, from + (to - from) * (i.toFloat() / n), time)
        }
        if (lift) fingers.up(finger, time)
    }
    private val crystalSeen get() = world.onScreen(world.crystal.at, high = world.crystal.high)

    /** As Android tells of a finger: the places since the last frame all at once, and the frames of a screen of its own. */
    @Test
    fun `a slow finger on the crystal shows a month, and a throw or a press shows none`() {
        world.setMonths(List(25) { it / 6 })
        fun most(speed: Float, over: Double): Float {
            val from = crystalSeen
            fingers.down(0, from, time)
            var most = 0f
            for (frame in 1..(over * 90).toInt()) {
                for (k in 1..3) fingers.move(0, from + V2(0f, speed * ((frame - 1 + k / 3f) / 90)), time + k / 270.0)
                time += 1.0 / 90
                world.step(1f / 90)
                most = maxOf(most, world.rings.down)
            }
            return most
        }
        assertTrue(most(speed = 100f, over = 1.5) > 0.9f)
        assertNotNull(world.rings.month)
        fingers.up(0, time)
        run(3.0)
        assertNull(world.rings.month)
        assertEquals(0f, most(speed = -900f, over = 0.2))
        fingers.up(0, time)
        run(4.0)
        assertEquals(0f, world.rings.down)
        tap(crystalSeen, long = 0.38)
        assertEquals(0f, world.rings.down)
    }

    @Test
    fun `a puzzle that is pressed is taken up`() {
        tap(world.onScreen(world.plan.slabs[20].middle))
        assertTrue(world.isUp(20))
        run(2.0)
        assertEquals(20, world.held?.slab)
    }

    @Test
    fun `the crystal goes where it is drawn, and on when it is thrown`() {
        val end = world.onScreen(world.plan.slabs[4].middle)
        slide(crystalSeen, end, over = 0.4)
        val at = world.crystal.at
        assertFalse(world.crystal.isOnTable)
        run(0.3)
        assertTrue(world.crystal.at.far(at) > 0.1f, "it goes on")
    }

    @Test
    fun `a finger that stops before it lifts throws nothing`() {
        val end = world.onScreen(world.plan.slabs[4].middle)
        slide(crystalSeen, end, over = 0.4, lift = false)
        run(0.5)
        fingers.move(0, end, time)
        val at = world.crystal.at
        run(0.1)
        fingers.up(0, time)
        run(0.2)
        assertTrue(world.crystal.at.far(at) < 0.15f)
    }

    @Test
    fun `the crystal pressed out on the floor takes up what it is on, and pressed at home it raises the table`() {
        tap(crystalSeen)
        assertNull(world.takes)
        assertTrue(world.isRaised)
        assertTrue(sight.looking is Looking.Table)
        world.send(6)
        run(3.0)
        tap(crystalSeen)
        assertTrue(world.isUp(6))
    }

    @Test
    fun `beside a puzzle in the hand is the way to put it back`() {
        world.takeUp6()
        fingers.down(0, V2(6f, 160f), time)
        run(0.1)
        fingers.up(0, time)
        run(2.0)
        assertNull(world.held)
    }
    private fun FloorWorld.takeUp6() {
        tap(onScreen(plan.slabs[6].middle))
        run(2.0)
        assertNotNull(held)
    }

    @Test
    fun `drawn across, the puzzle in the hand turns`() {
        world.takeUp6()
        val hand = world.hand
        slide(hand.middle, hand.middle + V2(hand.radius, 0f), over = 0.3)
        run(3.0)
        assertTrue(world.held!!.isOver)
    }

    @Test
    fun `two fingers coming apart come closer, and what is under them stays there`() {
        val was = world.camera.scale
        val middle = V2(200f, 600f)
        val held = world.onFloor(middle)
        fingers.down(0, middle - V2(30f, 0f), time)
        fingers.down(1, middle + V2(30f, 0f), time)
        for (i in 1..30) {
            run(1.0 / 120)
            fingers.move(0, middle - V2(30f + i, 0f), time)
            fingers.move(1, middle + V2(30f + i, 0f), time)
        }
        assertEquals(was * 2, world.camera.scale, was * 0.02f)
        assertTrue(world.onFloor(middle).far(held) < 0.03f)
        fingers.up(0, time)
        fingers.up(1, time)
        assertNull(world.held)
        val at = world.camera.at
        slide(V2(200f, 700f), V2(200f, 600f), over = 0.2)
        assertTrue(abs(world.camera.at.y - at.y) > 0.2f, "and then one finger moves the view")
    }

    @Test
    fun `near to, an animal says what it stands for first, and a second press is for its puzzle`() {
        val home = laid.standing().first().slab
        world.look(120f, world.plan.slabs[home].middle, world.frame.size / 2f)
        val index = world.herd.indexOfFirst { it.kind == laid.standing().first().kind }
        val foot = world.herd[index].at
        val body = world.onScreen(foot) - V2(0f, FloorWorld.width(120f) * 120 * 0.16f)
        tap(body)
        assertEquals(Looking.Animal(home), sight.looking)
        assertNull(world.takes)
        run(1.0)
        tap(body)
        assertTrue(world.takes != null || world.held != null)
    }

    @Test
    fun `whatever plays stops for a hand, which has then done what it came for`() {
        world.send(3)
        run(3.0)
        world.sitDown()
        run(3.0)
        assertNotNull(world.playing)
        tap(world.onScreen(world.plan.slabs[20].middle))
        assertTrue(world.playing?.isStopped ?: true)
        assertNull(world.takes)
    }

    @Test
    fun `three fingers are for the read-out, and move nothing`() {
        val was = world.camera
        for (i in 0..2) fingers.down(i, V2(80f + 90 * i, 700f), time)
        run(0.1)
        for (i in 0..2) fingers.up(i, time)
        assertEquals(1, threes)
        assertEquals(was, world.camera)
        assertNull(world.takes)
    }

    @Test
    fun `fingers the phone takes away let go of everything`() {
        slide(crystalSeen, world.onScreen(world.plan.slabs[4].middle), over = 0.2, lift = false)
        fingers.cancel(time)
        assertFalse(fingers.isDown)
        run(4.0)
        assertFalse(world.step(1f / 120), "it goes on with what it had, and stops by itself")
        assertEquals(0, threes)
    }

    @Test
    fun `a finger on the rim has the table, and the table comes up when it is pressed`() {
        world.send(6)
        run(3.0)
        val seen = world.tableSeen
        tap(seen.middle + V2(0f, seen.radius * 0.8f))
        assertTrue(world.isRaised)
    }

    @Test
    fun `a finger that turns the rim turns the table, and what it shows`() {
        tap(crystalSeen)
        run(2.0)
        val seen = world.tableSeen
        fun rim(angle: Float) = seen.middle + V2(cos(angle), sin(angle)) * (seen.radius * 0.85f)
        fingers.down(0, rim(1.2f), time)
        for (i in 1..120) {
            run(1.0 / 120)
            fingers.move(0, rim(1.2f - 2f * i / 120), time)
        }
        assertTrue(world.shown in 20..23, "${world.shown}")
        assertEquals(Looking.Table(world.shown), sight.looking)
        fingers.up(0, time)
        assertEquals(1, turned)
        run(6.0)
        assertEquals(25, world.shown)
    }

    @Test
    fun `the bell is pressed for sound, and again for none`() {
        val at = world.bellSeen.middle
        tap(at)
        assertTrue(sight.hasSound)
        assertEquals(0, turned)
        tap(at, long = 0.8)
        assertFalse(sight.hasSound, "a slow press is a press")
        // A finger that slides off it before it lifts has changed its mind.
        slide(at, at + V2(-120f, 0f), over = 0.2)
        assertFalse(sight.hasSound)
        run(1.0)
        assertEquals(0f, world.bell.down)
        // It is beside whatever else is done, and stops none of it.
        world.takeUp6()
        tap(at)
        assertTrue(sight.hasSound)
        assertEquals(false, world.held?.isReleased)
    }

    /** A finger that comes down on it as it goes is enough. */
    @Test
    fun `a puzzle on its way home is caught, and one that is pressed beside is let go`() {
        fun falling(): V2 {
            world.takeUp6()
            fingers.down(0, V2(6f, 160f), time)
            run(0.05)
            fingers.up(0, time)
            run(0.15)
            assertTrue(world.held!!.isReleased)
            return world.lying(6).at.let { world.camera.see(it, world.frame).at }
        }
        tap(falling(), long = 0.05)
        assertTrue(world.isUp(6), "caught")
        run(2.0)
        assertEquals(6, world.held?.slab)
        falling()
        tap(V2(8f, 160f), long = 0.05)
        run(2.0)
        assertNull(world.held)
    }
}
