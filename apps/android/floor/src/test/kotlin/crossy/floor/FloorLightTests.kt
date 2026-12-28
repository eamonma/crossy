package crossy.floor

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class FloorLightTests {
    private fun light(isDark: Boolean, change: FloorWorld.() -> Unit = {}): FloorLight {
        val world = FloorWorld(Floors.few, listOf(V3(1f, 0.4f, 0.2f), V3(0.2f, 1f, 0.8f), V3(1f, 1f, 1f), V3(1f, 1f, 1f)), Floors.inHand)
        world.frame = Floors.phone
        world.isDark = isDark
        world.runOut()
        world.change()
        world.runOut()
        return world.light
    }
    private val V3.most get() = maxOf(x, y, z)

    @Test
    fun `by night the crystal is the lamp, and by day the sun is`() {
        val night = light(isDark = true)
        val day = light(isDark = false)
        assertTrue(night.lampColour.most > night.sunColour.most * 4)
        assertTrue(day.sunColour.most > day.lampColour.most * 2)
        assertTrue(night.shine > 0)
        assertEquals(0f, day.shine)
    }

    @Test
    fun `its light takes the colour of the puzzle under it`() {
        val plain = light(isDark = true).lampColour
        val orange = light(isDark = true) { send(0) }.lampColour
        assertTrue(orange.y / orange.x < plain.y / plain.x - 0.2f)
    }

    @Test
    fun `tipping the phone moves the sun a little, and it stays up`() {
        val level = light(isDark = false).sun
        val tipped = light(isDark = false) { tip = V2(1f, -1f) }.sun
        assertNear(1f, tipped.long, 1e-4f)
        assertTrue((level - tipped).long in 0.05f..0.4f)
        assertTrue(tipped.z > 0.2f)
    }

    @Test
    fun `with less motion the phone's tip moves no light`() {
        val level = light(isDark = false).sun
        val tipped = light(isDark = false) {
            isCalm = true
            tip = V2(1f, -1f)
        }.sun
        assertTrue((level - tipped).long < 1e-5f)
    }
}
