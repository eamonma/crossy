// Stepping back as the room has it (apps/web/src/around/useStepBack.tsx): who takes a pinch, what brings the board
// back, and how a room opens.

package crossy.ui.around

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import crossy.design.IdentityRoster
import crossy.ui.GridGround
import crossy.ui.PersonRim
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class AroundModelTests {
    private val back = AroundBack(Offset(220f, 330f), Size(270f, 270f), place = 51f, isTight = true)
    private var ticks = 0
    private var left = 0

    private fun here(id: String) = AroundOne(id, AroundOne.Stands.Here)

    private fun model(vararg people: String = arrayOf("me", "bee")): AroundModel {
        var now = 0.0
        // Every look at the clock is a little later, as it is under a finger.
        return AroundModel(clock = { now += 0.008; now }).apply {
            onSettledAway = { ticks += 1 }
            leave = { left += 1 }
            back = this@AroundModelTests.back
            stand(people.map(::here), free = 0)
        }
    }

    private fun AroundModel.settle() {
        repeat(400) { if (!tick()) return }
    }

    @Test
    fun `a press steps back and a press comes back, with one tick as it settles away`() {
        val m = model()
        assertFalse(m.isShown)
        m.toggle()
        assertTrue(m.isOpen)
        assertEquals(1, left, "what is half typed is written down")
        assertEquals(0, ticks, "not as it leaves")
        m.settle()
        assertEquals(1, ticks)
        m.toggle()
        assertFalse(m.isOpen)
        assertTrue(m.isShown, "until the board is back")
        m.settle()
        assertFalse(m.isShown)
        assertFalse(m.isMoving)
        assertEquals(1, ticks, "nothing as it comes back")
    }

    @Test
    fun `a pinch smaller is taken only from the whole board, and larger only from away`() {
        val m = model()
        assertFalse(m.takesPinch(smaller = true, fromWholeBoard = false), "a zoomed board stops at its whole self first")
        assertTrue(m.takesPinch(smaller = true, fromWholeBoard = true))
        assertFalse(m.takesPinch(smaller = false, fromWholeBoard = true), "that is a zoom")
        m.toggle()
        assertTrue(m.takesPinch(smaller = true, fromWholeBoard = true), "on its way, either")
        m.settle()
        assertTrue(m.takesPinch(smaller = false, fromWholeBoard = true))
        assertFalse(m.takesPinch(smaller = true, fromWholeBoard = true), "there is nothing further back")
    }

    @Test
    fun `a pinch follows the fingers, and letting go settles on the nearer side`() {
        val m = model()
        m.hold(0.6)
        assertTrue(m.isShown)
        m.pinch(0.98)
        assertFalse(m.isOpen)
        m.pinch(0.7)
        assertTrue(m.isOpen)
        m.release()
        m.settle()
        assertTrue(m.isOpen)
        assertEquals(1, ticks)
        m.hold(0.6)
        m.pinch(1.5)
        m.release()
        m.release()
        m.settle()
        assertFalse(m.isShown)
    }

    @Test
    fun `one of them at a time, and going back lets go of them`() {
        val m = model()
        m.pick("bee")
        assertNull(m.picked, "nobody, with the board at its own size")
        m.toggle()
        m.settle()
        m.pick("bee")
        assertEquals("bee", m.picked)
        m.pick("me")
        assertEquals("me", m.picked)
        m.pick("me")
        assertNull(m.picked)
        m.pick("bee")
        m.stand(listOf(here("me"), here("cat")), free = 0)
        assertNull(m.picked, "they left")
        m.pick("me")
        m.close()
        assertNull(m.picked)
    }

    @Test
    fun `a finish brings the board back at once`() {
        val m = model()
        m.toggle()
        m.settle()
        m.drop()
        assertFalse(m.isOpen)
        assertFalse(m.isShown)
        assertTrue(m.motion.isAtBoard)
    }

    @Test
    fun `with no room there is no stepping back, and losing the room ends it`() {
        val m = model()
        m.back = null
        assertFalse(m.canStep)
        m.toggle()
        assertFalse(m.isShown)
        m.back = back
        m.toggle()
        m.settle()
        m.back = null
        assertFalse(m.isShown)
        assertFalse(model("me").canStep, "with nobody else there is nobody to see")
    }

    @Test
    fun `the back gesture leans the board in, and only ever comes back to it by finishing`() {
        val m = model()
        m.toggle()
        m.settle()
        m.lean(0.6f)
        assertTrue(m.motion.depth > 0)
        m.stand()
        m.settle()
        assertTrue(m.isOpen && m.motion.isAway)
        m.lean(0.6f)
        m.close()
        m.settle()
        assertFalse(m.isShown)
    }

    // MARK: What a finger lands on

    @Test
    fun `a press takes the person or the colour under it, or the board`() {
        val m = model()
        m.stand(listOf(here("me"), here("bee")), free = 3)
        m.toggle()
        m.settle()
        val picture = AroundPicture(m.motion, back.frame, back)
        for (one in m.standing) {
            val spot = picture.spot(one)!!
            assertEquals(one.id, picture.hit(Offset(spot.x, spot.y), m.standing))
        }
        assertNull(picture.hit(back.middle, m.standing), "the board")
        assertNull(picture.hit(Offset(5f, 5f), m.standing), "beside everybody")
    }

    // MARK: How a room opens

    private fun opens(
        live: Boolean = true, clear: Boolean = true, over: Boolean = false, can: Boolean = true, looked: Boolean = false,
        host: Boolean = false, started: Boolean = true, allowed: Boolean = true,
    ) = AroundOpening.of(live, clear, over, can, looked, host, started, allowed)

    @Test
    fun `a room with company is looked round once`() {
        assertEquals(AroundOpening.LOOK, opens())
        assertEquals(AroundOpening.LOOK, opens(host = true), "a host who comes back to a game under way")
        assertEquals(AroundOpening.WAIT, opens(host = true, started = false), "whoever started it, until their first press")
        assertEquals(AroundOpening.LOOK, opens(started = false))
        assertEquals(AroundOpening.NEVER, opens(looked = true))
        assertEquals(AroundOpening.NEVER, opens(can = false), "alone, or with no room to")
        assertEquals(AroundOpening.NEVER, opens(allowed = false))
    }

    @Test
    fun `a finished room never opens that way, and one not ready is asked again`() {
        assertEquals(AroundOpening.NEVER, opens(over = true))
        assertEquals(AroundOpening.NOT_YET, opens(live = false))
        assertEquals(AroundOpening.NOT_YET, opens(clear = false))
    }

    @Test
    fun `a look round ends by itself, and anything the person does ends the looking`() {
        val m = model()
        m.open(AroundOpening.LOOK)
        assertTrue(m.isLooking)
        m.settle()
        assertEquals(0, ticks, "nobody pressed, so nothing is felt")
        m.pick("bee")
        assertFalse(m.isLooking, "they stay to look")
        assertTrue(m.isOpen)
        val waits = model()
        waits.open(AroundOpening.WAIT)
        assertTrue(waits.isOpen && !waits.isLooking)
    }

    // MARK: The light, and the rim

    @Test
    fun `a lit square's letter reads, in every colour on every ground`() {
        for (ground in GridGround.entries) for (identity in IdentityRoster.colors) {
            val lit = AroundLit("me", setOf(1), ground.rosterColor(identity), ground)
            assertTrue(lit.fill.contrast(lit.ink) >= 4.5, "$ground ${identity.name}")
        }
    }

    @Test
    fun `another person's squares come up afresh while everything else stays back`() {
        val light = AroundLight()
        fun lit(id: String) = AroundLit(id, setOf(1), IdentityRoster.colors[0].lightGround, GridGround.STUDIO)
        light.show(lit("a"))
        var t = 0.0
        while (light.step(t)) t += 0.016
        assertEquals(1.0, light.coat)
        light.show(lit("b"))
        assertEquals(0.0, light.coat)
        assertEquals(1.0, light.dim)
        light.show(null)
        while (light.step(t)) t += 0.016
        assertNull(light.lit)
        assertEquals(1f, light.others)
    }

    @Test
    fun `a photo keeps a rim you can see, and no more than a tenth of a large face`() {
        for (size in listOf(16f, 22f, 24f, 26f, 32f, 44f, 64f)) {
            val rim = PersonRim.width(size)
            assertTrue(rim >= 2f && rim <= maxOf(2.5f, size * 0.1f), "$size: $rim")
        }
    }
}
