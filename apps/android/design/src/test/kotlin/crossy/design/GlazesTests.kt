package crossy.design

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.atan2
import kotlin.math.sqrt

// The kiln's colours (ENDGAME.md 5.9, the board fired late, 2026-12-19): the closing wave's thin
// glaze, the amber guard, and the animals' deep glaze. CSS color-mix and relative oklch on the web,
// held here in numbers so the three platforms fire the same pots.
class GlazesTests {
    private fun lch(c: RGBColor): DoubleArray {
        val lab = ThemeVectorTests.oklab(c)
        val h = (Math.toDegrees(atan2(lab[2], lab[1])) + 360) % 360
        return doubleArrayOf(lab[0], sqrt(lab[1] * lab[1] + lab[2] * lab[2]), h)
    }

    @Test
    fun aMixIsEachEndAtItsEnds() {
        val orange = IdentityRoster.orange.lightGround
        assertEquals(orange, Glazes.mix(orange, Glazes.BONE, 1.0))
        assertEquals(Glazes.BONE, Glazes.mix(orange, Glazes.BONE, 0.0))
    }

    @Test
    fun theThinGlazeIsThePersonsColourThreeFifthsOverBone() {
        // color-mix(in oklch, c 60%, bone): lightness and chroma run straight between the two.
        for (c in IdentityRoster.colors.flatMap { listOf(it.lightGround, it.darkGround) }) {
            val thin = Glazes.thin(c)
            val (l, ch, _) = lch(thin).toList()
            val a = lch(c)
            val b = lch(Glazes.BONE)
            assertEquals(a[0] * 0.6 + b[0] * 0.4, l, 0.01, "lightness of ${c.hexString}")
            assertTrue(ch < a[1] + 1e-3, "a thin glaze is never louder than the colour: ${c.hexString}")
        }
    }

    @Test
    fun theAmberGuardFiresGoldTowardUmber_andLeavesEveryOtherColour() {
        for (slot in IdentityRoster.colors) {
            for (c in listOf(slot.lightGround, slot.darkGround)) {
                val guarded = Glazes.amberGuard(slot, c)
                if (slot == IdentityRoster.gold) {
                    assertTrue(lch(guarded)[0] < lch(c)[0] - 0.05, "gold fires deeper: ${c.hexString}")
                    assertTrue(Glazes.distance(guarded, Glazes.GOLD) > Glazes.distance(c, Glazes.GOLD), "away from the house gold")
                } else {
                    assertEquals(c, guarded, slot.name)
                }
            }
        }
    }

    @Test
    fun theDeepGlazeIsHalfAsLightAndTwelveDegreesWarmer_inGamut() {
        for (c in IdentityRoster.colors.map { it.darkGround }) {
            val d = lch(Glazes.deep(c))
            val a = lch(c)
            assertEquals(a[0] * 0.5, d[0], 0.02, "half the lightness: ${c.hexString}")
            // Chroma only ever draws in, to fit sRGB.
            assertTrue(d[1] <= a[1] + 0.005, "chroma never grows: ${c.hexString}")
            if (d[1] > 0.04) {
                val turn = ((a[2] - d[2]) + 540) % 360 - 180
                assertEquals(12.0, turn, 3.0, "a touch warmer: ${c.hexString}")
            }
        }
    }
}
