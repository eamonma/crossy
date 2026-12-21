// What a flare paints on the board, and what the duck does to everything else, held to the letter's
// floor (design/solve/FLARE.md F8, F9; design/solve/ACCESSIBILITY.md): every letter keeps 4.5:1
// against what it sits on, on every ground (light, dark and every theme), for all twelve roster
// colours. The math is restated here rather than borrowed, so the tests do not grade their own
// homework. A coat lands on the square as an sRGB alpha composite, the way Compose draws it.

package crossy.ui

import crossy.design.IdentityRoster
import crossy.design.RGBColor
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

class FlarePaintTests {
    @Test
    fun inkKeepsFourAndAHalfToOneOnTheWash_everyRosterColour_everyGround_F8() {
        for (ground in GridGround.entries) {
            for (identity in IdentityRoster.colors) {
                val wash = composite(ground.rosterColor(identity), ground.board.cell, FlarePaint.WASH_ALPHA.toDouble())
                val ratio = contrast(ground.tokens.ink, wash)
                assertTrue(ratio >= 4.5, "$ground ${identity.name}: ink on the wash $ratio")
            }
        }
    }

    @Test
    fun theWashReadsAgainstThePlainSquare_F8() {
        // Loud enough to win a glance: the wash sits further from the paper than the viewer's own word.
        assertTrue(FlarePaint.WASH_ALPHA > BoardMarkStyle.TINT.wordAlpha)
    }

    @Test
    fun theCalledSquaresLetterAndInitialKeepFourAndAHalfToOne_everyRosterColour_everyGround_F8() {
        for (ground in GridGround.entries) {
            for (identity in IdentityRoster.colors) {
                val colour = ground.rosterColor(identity)
                val solid = FlarePaint.solid(colour, ground)
                val ratio = contrast(solid.mark, solid.fill)
                assertTrue(ratio >= 4.5, "$ground ${identity.name}: mark on the called square $ratio")
                assertTrue(solid.mark == ground.tokens.ink || solid.mark == ground.board.cell, "the mark is the board's ink or paper")
            }
        }
    }

    @Test
    fun theCalledSquareStaysTheCallersColourWhereverItAlreadyClears_F8() {
        for (ground in GridGround.entries) {
            for (identity in IdentityRoster.colors) {
                val colour = ground.rosterColor(identity)
                if (max(contrast(ground.tokens.ink, colour), contrast(ground.board.cell, colour)) >= 4.5) {
                    assertTrue(FlarePaint.solid(colour, ground).fill == colour, "$ground ${identity.name} kept as is")
                }
            }
        }
    }

    @Test
    fun aDuckedSquareKeepsEveryLettersFloor_everyGround_F9() {
        for (ground in GridGround.entries) {
            val ducked = FlarePaint.duckedSquare(ground, depth = 1f)
            assertTrue(contrast(ground.tokens.ink, ducked) >= 4.5, "$ground: ink on a ducked square")
            assertTrue(contrast(ground.graphite, ducked) >= 3.0, "$ground: pencil on a ducked square")
            assertTrue(ducked != ground.board.cell, "$ground: the square steps back")
            for (identity in IdentityRoster.colors) {
                val friend = composite(
                    ground.rosterColor(identity),
                    ducked,
                    BoardMarkStyle.TINT.teammateAlpha * BoardDuck.treatment(1f).toDouble(),
                )
                assertTrue(contrast(ground.tokens.ink, friend) >= 4.5, "$ground ${identity.name}: ink on a ducked friend's coat")
            }
        }
    }

    @Test
    fun theLinesWordsKeepFourAndAHalfToOneOnItsWash_everyRosterColour_everyGround_F11() {
        for (ground in GridGround.entries) {
            for (identity in IdentityRoster.colors) {
                val wash = FlarePaint.lineWash(ground.rosterColor(identity), ground)
                assertTrue(contrast(ground.tokens.ink, wash) >= 4.5, "$ground ${identity.name}: the names on the line")
                val quiet = FlarePaint.lineQuiet(ground)
                assertTrue(contrast(quiet, wash) >= 4.5, "$ground ${identity.name}: the clue on the line ${contrast(quiet, wash)}")
            }
        }
    }

    @Test
    fun anUnduckedSquareIsThePlainSquare_F9() {
        for (ground in GridGround.entries) assertTrue(FlarePaint.duckedSquare(ground, depth = 0f) == ground.board.cell)
    }

    // MARK: WCAG, restated

    private fun linear(component: Int): Double {
        val c = component / 255.0
        return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
    }

    private fun luminance(color: RGBColor): Double =
        0.2126 * linear(color.red) + 0.7152 * linear(color.green) + 0.0722 * linear(color.blue)

    private fun contrast(a: RGBColor, b: RGBColor): Double {
        val la = luminance(a)
        val lb = luminance(b)
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    private fun composite(top: RGBColor, base: RGBColor, opacity: Double): RGBColor {
        fun mix(t: Int, b: Int) = (t * opacity + b * (1 - opacity)).roundToInt()
        return RGBColor(mix(top.red, base.red), mix(top.green, base.green), mix(top.blue, base.blue))
    }
}
