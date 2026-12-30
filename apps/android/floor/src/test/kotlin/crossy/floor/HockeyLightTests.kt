package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The light over the rink: even while the wall is up, and the floor's own before and after. The twin of iOS
 *  HockeyLightTests by name. */
class HockeyLightTests {
    private fun world(isDark: Boolean) = Floors.world(Floors.round(40)).apply {
        this.isDark = isDark
        runOut()
    }

    @Test
    fun anEvenLightIsStraightAbove_andTheLampInTheGlassNoLongerBurns() {
        for (isDark in listOf(false, true)) {
            val world = world(isDark)
            val was = world.light
            val glow = world.glow.long
            world.playHockey()
            world.run(1.4f)
            val now = world.light
            assertTrue(now.sun.z > 0.85f, "no long shadows")
            assertTrue(now.lampColour.long < was.lampColour.long * 0.35f)
            assertEquals(0f, world.gathers, "nor the long one the glass throws by a low sun")
            assertTrue(now.sky.x > was.sky.x)
            if (isDark) assertTrue(world.glow.long < glow)
        }
    }

    @Test
    fun aFlatThingIsAsBrightAsItWas_nearEnough_byDay_andBrighterByNight() {
        fun flat(l: FloorLight) = l.sky.y + l.sunColour.y * (l.sun.z + 0.12f) / 1.12f
        for (isDark in listOf(false, true)) {
            val world = world(isDark)
            val was = flat(world.light)
            world.playHockey()
            world.run(1.4f)
            val now = flat(world.light)
            if (isDark) assertTrue(now > was * 1.5f) else assertNear(was, now, was * 0.12f)
        }
    }

    @Test
    fun itComesAsTheWallRises_andGoesAsItSinks_withNoJump() {
        for (isDark in listOf(false, true)) {
            val world = world(isDark)
            val floors = world.light
            var was = floors
            fun watch(frames: Int) = repeat(frames) {
                world.step(1f / 120)
                val now = world.light
                assertTrue((now.sun - was.sun).long < 0.05f)
                assertTrue((now.sky - was.sky).long < 0.03f)
                was = now
            }
            world.playHockey()
            watch(150)
            world.leaveHockey()
            watch(150)
            world.run(3f)
            assertTrue((world.light.sun - floors.sun).long < 1e-3f)
            assertTrue((world.light.sky - floors.sky).long < 1e-3f)
        }
    }
}
