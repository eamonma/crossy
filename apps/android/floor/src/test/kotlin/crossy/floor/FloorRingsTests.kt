package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/** The months of a floor: none at rest, one under a slow hand, and none for a hand that is about something else. The twin
 *  of iOS FloorRingsTests by name, and then what is Android's: a finger that is told of many times a frame, and screens
 *  that draw sixty, ninety and a hundred and twenty times a second. */
class FloorRingsTests {
    /** So many puzzles, thirteen to a month, the last of them in the last month. */
    private fun world(count: Int = 40, each: Int = 13, calm: Boolean = false, animals: List<Int> = emptyList(), late: Map<Int, Int> = emptyMap()): FloorWorld {
        val plan = Floors.round(count)
        return Floors.world(plan, animals.map { FloorWorld.Standing("k$it", it, plan.slabs[it].middle) }).apply {
            isCalm = calm
            setMonths(List(count) { late[it] ?: (it / each) })
            runOut()
            takeTold()
        }
    }
    private fun months(told: List<FloorTold>): Int = told.count { it == FloorTold.Month }

    /** A finger takes the crystal in a straight line, at so many points a second. What was felt, and the most of the light
     *  that went down on the way. */
    private fun FloorWorld.slide(to: V2, speed: Float): Pair<List<FloorTold>, Float> {
        val from = crystal.at
        val scale = camera.scale
        press()
        val n = max(1, (from.far(to) * scale / speed * 120).toInt())
        val told = ArrayList<FloorTold>()
        var down = 0f
        for (i in 1..n) {
            drag(from + (to - from) * (i.toFloat() / n))
            told += run(1f / 120 + 1e-5f)
            down = max(down, rings.down)
        }
        return told to down
    }

    /** Where each puzzle's light is, seen: against what it has at rest. */
    private fun FloorWorld.light(index: Int): Float = ringLight(index) * (1 - dim)
    private fun FloorWorld.isAtRest(): Boolean =
        rings.month == null && rings.down == 0f && dim == 0f && plan.slabs.indices.all { ringLight(it) == 1f && ringColour(it) == 0f }
    private val way = V2(1f, 0.8f).let { it / it.long }

    // At rest

    @Test
    fun `at rest the floor is as it was`() {
        for (count in listOf(3, 40, 200)) {
            val world = world(count)
            assertTrue(world.isAtRest())
            world.send(count - 1)
            assertTrue(world.runOut())
            assertTrue(world.isAtRest(), "the crystal stands on a puzzle, and no hand is on it")
        }
    }

    // A slow hand

    @Test
    fun `a slow crystal lets the lights down on every month but its own`() {
        for (isDark in listOf(false, true)) {
            val world = world(200)
            world.isDark = isDark
            world.slide(world.plan.slabs[150].middle, speed = 100f)
            world.run(0.6f)
            assertEquals(150 / 13, world.rings.month)
            for (index in world.plan.slabs.indices) {
                if (index / 13 == 150 / 13) assertTrue(world.light(index) >= 0.99f, "$index has all of its light")
                else assertTrue(world.light(index) < 0.4f, "$index")
            }
            assertTrue(world.dim > 0.1f, "the ground and the table with them")
        }
    }

    @Test
    fun `a hand that stops after a quick way has its month a moment later`() {
        val world = world()
        world.slide(world.plan.slabs[20].middle, speed = 1400f)
        assertNull(world.rings.month)
        world.run(0.5f)
        assertEquals(20 / 13, world.rings.month)
        assertTrue(world.runOut(), "and nothing is drawn while that hand keeps still")
        assertEquals(20 / 13, world.rings.month)
        assertEquals(1f, world.rings.down)
    }

    @Test
    fun `going on, the month changes, one at a time, with a tick for each`() {
        val world = world(200)
        world.slide(world.plan.slabs[190].middle, speed = 100f)
        world.run(0.5f)
        val first = world.rings.month
        val (told, _) = world.slide(world.plan.slabs[100].middle, speed = 100f)
        val after = world.run(0.6f)
        assertNotEquals(first, world.rings.month)
        assertEquals(100 / 13, world.rings.month)
        assertTrue(months(told + after) > 0)
    }

    /** Two months lie side by side under a hand that goes over them quickly, and neither may flicker. */
    @Test
    fun `a month that is only passed does not show`() {
        val world = world(200, each = 1)
        world.slide(world.plan.slabs[190].middle, speed = 100f)
        world.run(0.5f)
        assertNotNull(world.rings.month)
        val seconds = world.plan.slabs[190].middle.far(world.plan.slabs[180].middle) * world.camera.scale / 400
        val (told, _) = world.slide(world.plan.slabs[180].middle, speed = 400f)
        assertTrue(months(told) <= seconds / FloorRings.CHANGES + 1)
    }

    @Test
    fun `let go, it leaves a moment after`() {
        val world = world()
        world.slide(world.plan.slabs[20].middle, speed = 100f)
        world.run(0.5f)
        world.letGo(V2.ZERO)
        world.run(FloorRings.LINGERS * 0.8f)
        assertEquals(20 / 13, world.rings.month)
        world.run(0.2f + FloorRings.GOES * 2)
        assertTrue(world.isAtRest())
        assertTrue(world.runOut())
    }

    @Test
    fun `coming and going can be cut short`() {
        val world = world()
        world.slide(world.plan.slabs[20].middle, speed = 1400f)
        var frames = 0
        while (world.rings.month == null && frames++ < 600) world.step(1f / 120)
        world.run(0.05f)
        val half = world.rings.down
        assertTrue(half > 0.2f && half < 0.95f, "$half")
        world.letGo(V2(2000f, 0f))
        var last = half
        repeat(20) {
            world.step(1f / 120)
            assertTrue(world.rings.down <= last, "from where it was, and straight back")
            last = world.rings.down
        }
        assertTrue(last < half * 0.4f, "$last")
    }

    // Not for a throw, nor for anything else

    @Test
    fun `a quick throw shows nothing, at any count, nor to whoever is new`() {
        for ((count, speed, isNew) in listOf(Triple(40, 900f, false), Triple(40, 2400f, false), Triple(200, 900f, true), Triple(200, 2400f, true))) {
            val world = world(count)
            world.setMonthsNew(isNew)
            val (_, down) = world.slide(way * (speed * 0.16f / world.camera.scale), speed)
            world.letGo(way * speed)
            assertEquals(0f, down)
            repeat(600) {
                world.step(1f / 120)
                assertEquals(0f, world.rings.down, "nor on its way over the floor")
            }
        }
    }

    /** Air hockey begins with a flick of the crystal, and a soft one is one too. */
    @Test
    fun `the way into air hockey shows nothing`() {
        for (speed in listOf(300f, 900f, 2200f)) {
            val world = world()
            world.hockeyRoom = V2(62f, 34f)
            world.openHockey(isOn = true, isOut = false)
            // Off a puzzle: from the table a soft one only goes back to its seat.
            world.send(9)
            world.runOut()
            var (_, most) = world.slide(world.crystal.at + way * (speed * 0.14f / world.camera.scale), speed)
            world.letGo(way * speed)
            repeat(720) {
                world.step(1f / 120)
                most = max(most, world.rings.down)
            }
            assertNotNull(world.mallets, "$speed")
            world.takeMallet(finger = null)
            repeat(240) {
                world.step(1f / 120)
                most = max(most, world.rings.down)
            }
            assertEquals(0f, most, "$speed")
        }
    }

    /** Lit when the mallet is taken, the lights are up again before the wall is. */
    @Test
    fun `the lights are up before the wall is`() {
        val world = world()
        world.hockeyRoom = V2(62f, 34f)
        world.openHockey(isOn = true, isOut = true)
        world.slide(world.plan.slabs[20].middle, speed = 100f)
        world.run(0.5f)
        world.letGo(V2.ZERO)
        assertEquals(1f, world.rings.down, 0.01f)
        world.takeMallet(finger = null)
        world.run(0.6f)
        assertTrue(world.hockey != null && world.rings.down == 0f)
    }

    @Test
    fun `an animal being picked up brings no month`() {
        val world = world(40, animals = listOf(2))
        val from = world.plan.slabs[2].middle
        world.send(world.plan.closest(from + V2(2.4f, 0f))!!)
        world.runOut()
        // It was in the way of that one.
        world.animals[0].apply {
            at = from
            speed = V2.ZERO
            isSliding = false
            goesHome = false
        }
        world.takeTold()
        val (told, down) = world.slide(from - V2(0.4f, 0f), speed = 330f)
        assertTrue(FloorTold.Climbs in told)
        assertEquals(0f, down)
        var frames = 0
        while (world.herd[world.rider!!].up < 0.9f && frames++ < 600) {
            world.step(1f / 120)
            assertEquals(0f, world.rings.down, "not while it climbs")
        }
        world.run(0.6f)
        assertEquals(1f, world.rings.down, 0.05f, "and then it is a hand that rests")
    }

    @Test
    fun `a puzzle taken up, or all of them playing, takes the month away`() {
        val world = world()
        world.slide(world.plan.slabs[20].middle, speed = 100f)
        world.run(0.5f)
        world.letGo(V2.ZERO)
        world.takeUp(20)
        world.run(0.5f)
        assertEquals(0f, world.rings.down)
        world.putBack()
        world.runOut()
        world.slide(V2.ZERO, speed = 200f)
        world.letGo(V2.ZERO)
        var frames = 0
        while (world.playing == null && frames++ < 1200) world.step(1f / 120)
        world.run(0.5f)
        assertEquals(0f, world.rings.down)
        assertNull(world.rings.month)
    }

    @Test
    fun `a press is not a hand that rests`() {
        val world = world()
        world.send(20)
        world.runOut()
        world.press()
        world.run(0.39f)
        assertEquals(0f, world.rings.down, "a press is as long as four tenths of a second")
        world.run(0.4f)
        assertEquals(20 / 13, world.rings.month)
    }

    /** Somebody presses the crystal, waits, and throws it. */
    @Test
    fun `a throw after a short rest shows nothing`() {
        for (wait in listOf(0.1f, 0.25f, 0.39f)) {
            val world = world()
            world.press()
            world.run(wait)
            val from = world.crystal.at
            for (i in 1..18) {
                world.drag(from + way * (1200 / world.camera.scale * i / 120))
                world.step(1f / 120)
                assertEquals(0f, world.rings.down, "$wait")
            }
            world.letGo(way * 1200f)
            repeat(240) {
                world.step(1f / 120)
                assertEquals(0f, world.rings.down, "$wait")
            }
        }
    }

    // The table

    @Test
    fun `a hand on the table, or its rim, has the month that stands at`() {
        for (isRim in listOf(false, true)) {
            val world = world()
            if (isRim) {
                world.raiseTable(true)
                world.runOut()
                world.takeTable(world.tableSeen.middle + V2(0f, world.tableSeen.radius * 0.8f))
            } else {
                world.press()
            }
            world.run(0.7f)
            assertEquals(39 / 13, world.rings.month, if (isRim) "the rim" else "the crystal in its place")
        }
    }

    /** Round from the dimple at the foot, the way that goes back in time. */
    private fun FloorWorld.dimple(): (Float) -> V2 {
        val seen = tableSeen
        return { angle -> seen.middle + V2(-sin(angle), cos(angle)) * (seen.radius * 0.8f) }
    }

    @Test
    fun `the rim turned back goes from month to month, and one thrown shows nothing`() {
        val world = world(36, each = 12)
        world.raiseTable(true)
        world.runOut()
        val rim = world.dimple()
        var angle = 0f
        val seen = ArrayList<Int>()
        world.takeTable(rim(0f))
        repeat(5 * 120) {
            angle -= 3f / 120
            world.turnTable(rim(angle))
            world.step(1f / 120)
            world.rings.month?.let { if (it != seen.lastOrNull()) seen += it }
        }
        assertEquals(listOf(2, 1, 0), seen, "each once, back in time")
        world.letGoTable(rim(angle), speed = V2.ZERO)
        world.runOut()
        assertTrue(world.isAtRest())

        angle = 0f
        world.raiseTable(true)
        world.runOut()
        world.takeTable(rim(0f))
        repeat(18) {
            angle -= 18f / 120
            world.turnTable(rim(angle))
            world.step(1f / 120)
            assertEquals(0f, world.rings.down)
        }
        world.letGoTable(rim(angle), speed = V2(1800f, 0f))
        repeat(600) {
            world.step(1f / 120)
            assertEquals(0f, world.rings.down)
        }
    }

    // Which month

    @Test
    fun `one that joined late is of the month it was solved in, wherever it lies`() {
        val world = world(40, late = mapOf(37 to 0))
        world.slide(world.plan.slabs[39].middle, speed = 100f)
        world.run(0.6f)
        assertTrue(world.light(37) < 0.4f, "it lies among the last and is not one of them")
        world.letGo(V2.ZERO)
        world.slide(world.plan.slabs[37].middle, speed = 100f)
        world.run(0.8f)
        assertEquals(0, world.rings.month)
        assertTrue(world.light(2) >= 0.99f)
    }

    @Test
    fun `where every puzzle is of one month nothing is told apart`() {
        val world = world(3)
        val (_, down) = world.slide(world.plan.slabs[2].middle, speed = 100f)
        val told = world.run(1f)
        assertEquals(0f, down)
        assertEquals(0, months(told))
        assertTrue(world.isAtRest())
        assertTrue(world.runOut(), "and nothing waits to be drawn")
    }

    // Without a hand

    @Test
    fun `a month can be shown without a hand, until there is one`() {
        val world = world()
        world.showMonth(1)
        assertTrue(world.runOut())
        assertEquals(1, world.rings.month)
        assertEquals(1f, world.rings.down)
        assertTrue(world.light(14) >= 0.99f)
        world.run(3f)
        assertEquals(1, world.rings.month, "it stays")
        world.takeUp(14)
        world.run(1f)
        assertNull(world.rings.month)
        assertEquals(0f, world.rings.down)
    }

    // Less motion, and whoever is new

    @Test
    fun `with less motion only the light changes`() {
        val world = world(calm = true)
        world.slide(world.plan.slabs[20].middle, speed = 100f)
        world.run(1f)
        assertEquals(20 / 13, world.rings.month)
        for (index in world.plan.slabs.indices) {
            assertEquals(0f, world.highOf(index), 1e-3f)
            assertEquals(1f, world.largeOf(index))
        }
    }

    @Test
    fun `whoever is new sees a month sooner, and for longer, once`() {
        val world = world()
        world.setMonthsNew(true)
        world.slide(world.plan.slabs[30].middle, speed = 190f)
        assertNotNull(world.rings.month, "faster than a slow hand is for anybody else")
        world.letGo(V2.ZERO)
        world.run(FloorRings.LINGERS * 2)
        assertNotNull(world.rings.month)
        assertTrue(world.runOut())
        assertFalse(world.rings.isNew)
        world.slide(world.plan.slabs[20].middle, speed = 190f)
        assertNull(world.rings.month)
    }

    @Test
    fun `the tick of a month is lower and softer than a joint, and not heard`() {
        val month = FloorFeel.taps(FloorTold.Month).single()
        assertTrue(month.sharpness < FloorFeel.taps(FloorTold.Joint(0.5f))[0].sharpness / 2)
        assertTrue(month.intensity > FloorFeel.taps(FloorTold.Night)[0].intensity)
        assertTrue(month.after > 0)
        assertNull(FloorSounds(isOn = true).hear(FloorTold.Month, note = 0, at = 1.0))
        // One of the phone's own, and the lowest it has.
        assertEquals(FloorGrain.Beat.LOW, FloorGrain.beat(month))
    }

    // On Android

    /** However often the screen draws, and however often a finger is told of in between, the same hand has the same month
     *  at the same time. */
    @Test
    fun `sixty, ninety and a hundred and twenty frames say the same`() {
        fun shows(rate: Int, tells: Int, act: FloorWorld.(Float) -> Unit, begin: FloorWorld.() -> Unit): Float? {
            val world = world(200)
            world.begin()
            var time = 0f
            while (time < 3f) {
                // Every place the finger has been since the last frame, and then that frame.
                for (i in 1..tells) world.act(time + i.toFloat() / tells / rate)
                world.step(1f / rate)
                time += 1f / rate
                if (world.rings.month != null) return time
            }
            return null
        }
        val rates = listOf(60 to 1, 60 to 4, 90 to 1, 90 to 3, 120 to 1, 120 to 2, 24 to 8)
        fun crystal(speed: Float) = rates.map { (rate, tells) ->
            shows(rate, tells, act = { drag(V2(0f, speed / camera.scale * it)) }, begin = { press() })
        }
        fun rim(turns: Float) = rates.map { (rate, tells) ->
            var rim: (Float) -> V2 = { V2.ZERO }
            shows(rate, tells, act = { turnTable(rim(-turns * TAU * it)) }, begin = {
                raiseTable(true)
                runOut()
                rim = dimple()
                takeTable(rim(0f))
            })
        }
        for (times in listOf(crystal(110f), rim(0.4f), rim(0.8f), rim(1.05f))) {
            assertTrue(times.all { it != null && abs(it - times[4]!!) < 0.045f }, "$times")
        }
        // And a throw has none at any.
        assertTrue(rim(2.6f).all { it == null })
        assertTrue(crystal(900f).take(6).all { it == null || it > 0.9f }, "${crystal(900f)}")
    }

    /** What is compared is points of the phone's own, and not pixels or places: the same hand on a smaller floor, whose
     *  puzzles are larger, is as slow. */
    @Test
    fun `slow is so many points a second, however large the puzzles are`() {
        for (count in listOf(40, 200)) for ((speed, isSlow) in listOf(120f to true, 200f to false)) {
            val world = world(count)
            // From one place to another over the last month's puzzles, there and back.
            world.press()
            var shown = false
            for (i in 1..240) {
                world.drag(V2(0f, speed / world.camera.scale * i / 120))
                world.step(1f / 120)
                shown = shown || world.rings.month != null
            }
            assertEquals(isSlow, shown, "$count at $speed")
        }
    }

    /** It is asked for in every step of every frame, and rubbish is what makes a frame late. */
    @Test
    fun `a month makes no rubbish, whatever the hand does`() {
        val threads = java.lang.management.ManagementFactory.getThreadMXBean() as com.sun.management.ThreadMXBean
        val world = world(200)
        fun made(steps: Int): Long {
            val before = threads.currentThreadAllocatedBytes
            repeat(steps) { world.stepRings(1f / 120) }
            return threads.currentThreadAllocatedBytes - before
        }
        made(10)
        val asking = made(0)
        world.press()
        world.drag(world.plan.slabs[190].middle)
        world.run(1f)
        assertNotNull(world.rings.month)
        assertEquals(asking, made(400), "held")
        // Over another month, and then let go.
        world.crystal.at = world.plan.slabs[150].middle
        assertEquals(asking, made(400), "changing")
        assertEquals(150 / 13, world.rings.month)
        world.letGo(V2.ZERO)
        assertEquals(asking, made(400), "going")
        assertNull(world.rings.month)
        assertEquals(0f, world.rings.down)
    }
}
