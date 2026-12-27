package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** What the hand feels: quiet, and more for what is harder. The twin of iOS FloorFeelTests. */
class FloorFeelTests {
    @Test
    fun `glass on porcelain is nothing at rest, grows with speed, and stays quiet`() {
        assertEquals(0f, FloorFeel.drag(0f, isOnGlaze = true).intensity)
        var last = 0f
        for (speed in 20..3000 step 40) {
            val now = FloorFeel.drag(speed.toFloat(), isOnGlaze = true).intensity
            assertTrue(now >= last && now <= 0.4f)
            last = now
        }
        assertTrue(last > 0.25f)
    }

    @Test
    fun `over a joint there is less to feel`() {
        assertTrue(FloorFeel.drag(500f, isOnGlaze = false).intensity < FloorFeel.drag(500f, isOnGlaze = true).intensity)
    }

    @Test
    fun `the table is the heaviest, and a joint the sharpest`() {
        val table = FloorFeel.taps(FloorTold.Table(1f))
        val joint = FloorFeel.taps(FloorTold.Joint(1f))
        val animal = FloorFeel.taps(FloorTold.Climbs)
        assertTrue(table[0].intensity > joint[0].intensity)
        assertTrue(joint[0].sharpness > table[0].sharpness)
        assertTrue(animal.size > 1, "small feet, more than one")
        for (tap in table + joint + animal) assertTrue(tap.intensity in 0f..1f && tap.sharpness in 0f..1f)
    }

    // As it was held

    // The owner held the floor on a phone on 2026-12-26 and approved how the crystal feels (docs/design/brand-log/
    // 2026-12-26-iphone-floor.md). These are its numbers as they were in that hand, and Android's are the same. A
    // change to one is a change to what was approved, and wants a hand again.

    @Test
    fun `the crystal's weight and glide are as they were approved`() {
        assertEquals(4.8f, FloorCrystal.FOLLOWS_HZ)
        assertEquals(0.88f, FloorCrystal.FOLLOWS_DAMP)
        assertEquals(1.5f, FloorCrystal.DRAG)
        assertEquals(170f, FloorCrystal.GRIP)
        assertEquals(95f, FloorCrystal.SETTLES)
        assertEquals(2600f, FloorCrystal.FASTEST)
        assertEquals(0.24f, FloorPlan.MARGIN)
    }

    /** The same as a hand has it: where the crystal is a tenth of a second behind a finger, how far a throw goes,
     *  and how large it is. */
    @Test
    fun `what comes of those numbers is as it was approved`() {
        val world = Floors.world()
        world.runOut()
        world.press()
        world.drag(V2(1.3f, 0f))
        world.run(0.1f)
        assertNear(1.06596f, world.crystal.at.x, 0.004f)
        val thrown = FloorCrystal()
        thrown.slide(V2(1000f, 0f), 100f)
        repeat(1200) { thrown.glide(1f / 120, 100f) }
        assertNear(497.56f, thrown.at.x * 100, 1f)
        for ((scale, size) in listOf(26f to 43f, 100f to 66f)) {
            val sized = Floors.world()
            sized.camera = FloorCamera(V2.ZERO, scale)
            sized.send(0)
            sized.runOut()
            assertNear(size, sized.crystalSize * scale, 0.1f)
        }
    }

    @Test
    fun `what is felt is as it was approved`() {
        fun check(speed: Float, onGlaze: Boolean, intensity: Float, sharpness: Float) {
            val now = FloorFeel.drag(speed, onGlaze)
            assertNear(intensity, now.intensity, 1e-3f)
            assertNear(sharpness, now.sharpness, 1e-3f)
        }
        check(100f, true, 0.1177f, 0.3454f)
        check(420f, true, 0.21f, 0.45f)
        check(1500f, true, 0.2944f, 0.5456f)
        check(420f, false, 0.0945f, 0.45f)
        fun tap(intensity: Float, sharpness: Float, after: Float = 0f, long: Float = 0f) = FloorFeel.Tap(intensity, sharpness, after, long)
        fun same(want: List<FloorFeel.Tap>, told: FloorTold) {
            val got = FloorFeel.taps(told)
            assertEquals(want.size, got.size)
            for ((a, b) in want.zip(got)) {
                assertNear(a.intensity, b.intensity, 1e-5f)
                assertNear(a.sharpness, b.sharpness, 1e-5f)
                assertNear(a.after, b.after, 1e-5f)
                assertNear(a.long, b.long, 1e-5f)
            }
        }
        same(listOf(tap(0.55f, 0.85f)), FloorTold.Joint(1f))
        same(listOf(tap(0.8f, 0.45f)), FloorTold.Edge(1f))
        same(listOf(tap(0.9f, 0.3f), tap(0.3f, 0.12f, after = 0.012f, long = 0.09f)), FloorTold.Table(1f))
        same(listOf(tap(0.28f, 0.6f), tap(0.22f, 0.7f, after = 0.07f), tap(0.42f, 0.35f, after = 0.19f)), FloorTold.Climbs)
        same(listOf(tap(0.55f, 0.75f)), FloorTold.Bump(1f))
    }

    @Test
    fun `its light is as it was approved`() {
        fun light(isDark: Boolean) = Floors.world().also {
            it.isDark = isDark
            it.runOut()
        }.light
        val night = light(true)
        val day = light(false)
        fun same(want: V3, got: V3) = assertTrue((want - got).long < 1e-5f, "$want, $got")
        same(V3(1f, 0.93f, 0.8f) * 2.5f, night.lampColour)
        same(V3(0.17f, 0.2f, 0.29f), night.sunColour)
        assertEquals(0.24f, night.shine)
        same(V3(1f, 0.93f, 0.8f) * 0.42f, day.lampColour)
        same(V3(1.3f, 1.23f, 1.1f), day.sunColour)
        same(V3(-0.7596f, 0.5275f, 0.38f).unit, day.sun)
    }
}
