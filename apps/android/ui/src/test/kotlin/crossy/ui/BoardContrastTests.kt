package crossy.ui

import crossy.design.IdentityRoster
import crossy.design.RGBColor
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

// Mirrors apps/ios/Tests/CrossyUITests/BoardContrastTests.swift. The solving board must read by shape
// and by tone on both grounds (owner direction 2026-12-05, "cursor by shape, dark board contrast"; the
// tint default restored the same day). Three parts:
//
// 1. The paper. Open squares separate from blocks, grid lines read as lines, glyph ink stays crisp,
//    and every highlight coat still reads on the lifted dark cell.
// 2. The rim, in the outlined style only. A stroke is a non-text indicator, so its floor is WCAG
//    1.4.11's 3:1, held against the paper it actually meets: the plain cell, and the active word's
//    tinted paper. Held for all twelve roster colors on both grounds.
// 3. The coats, in both styles. Letters sit on them, so ink keeps WCAG's 4.5:1 text floor on every
//    coat either style paints, for all twelve roster colors on both grounds.
//
// The WCAG math is restated here rather than borrowed from the production helper, so the tests do
// not grade their own homework. Coats are composited over the cell in sRGB, the way a Compose alpha
// fill lands on screen.
class BoardContrastTests {
    // The paper

    @Test
    fun openSquaresSeparateFromBlocks_onEveryGround_ID6() {
        for (ground in GridGround.entries) {
            assertTrue(contrast(ground.board.cell, ground.board.block) >= 1.6, "$ground: open square vs block")
        }
    }

    @Test
    fun glyphInkStaysAbove10To1OnTheCell_onEveryGround_ID6() {
        for (ground in GridGround.entries) {
            assertTrue(contrast(ground.tokens.ink, ground.board.cell) > 10, "$ground: ink vs open square")
        }
    }

    @Test
    fun gridLinesReadAsLinesNotAPattern_onEveryGround_ID6() {
        for (ground in GridGround.entries) {
            val ratio = contrast(ground.board.gridLine, ground.board.cell)
            assertTrue(ratio >= 1.35, "$ground: grid line vs cell $ratio")
            assertTrue(ratio <= 1.8, "$ground: grid line vs cell $ratio")
        }
    }

    @Test
    fun clueNumbersHoldTheirLegibility_onEveryGround_ID6() {
        for (ground in GridGround.entries) {
            assertTrue(contrast(ground.board.number, ground.board.cell) >= 3.5, "$ground: clue number vs cell")
        }
    }

    @Test
    fun checkCoatStillReadsOnTheCellAndUnderInk_onEveryGround_PROTOCOL10() {
        for (ground in GridGround.entries) {
            val board = ground.board
            assertTrue(contrast(board.check, board.cell) >= 1.15, "$ground: check coat vs cell")
            assertTrue(contrast(ground.tokens.ink, board.check) >= 7, "$ground: ink vs check coat")
        }
    }

    // The rim (outlined style)

    @Test
    fun outlinedRimClears3To1AgainstCellAndWord_everyRosterColor_everyGround() {
        for (ground in GridGround.entries) {
            val cell = ground.board.cell
            for (identity in IdentityRoster.colors) {
                val tint = ground.rosterColor(identity)
                val rim = ground.rim(tint)
                val word = composite(tint, cell, BoardMarkStyle.OUTLINED.wordAlpha.toDouble())
                assertTrue(contrast(rim, cell) >= 3, "$ground ${identity.name}: rim vs cell")
                assertTrue(contrast(rim, word) >= 3, "$ground ${identity.name}: rim vs word paper")
            }
        }
    }

    @Test
    fun outlinedRimIsTheFullIdentityColorWhereverItAlreadyClears() {
        // The rim is the person's color. It deepens only as far as the floor needs, and only for the
        // slot that needs it, never as a blanket darkening.
        val deepened = mutableListOf<String>()
        for (ground in GridGround.entries) {
            for (identity in IdentityRoster.colors) {
                val tint = ground.rosterColor(identity)
                val rim = ground.rim(tint)
                if (rim != tint) {
                    deepened += "$ground.${identity.name}"
                    // Still recognizably that color: no channel moves more than 10%.
                    for ((a, b) in listOf(rim.red to tint.red, rim.green to tint.green, rim.blue to tint.blue)) {
                        assertTrue(abs(a - b) <= 26, "$ground ${identity.name} moved too far")
                    }
                }
            }
        }
        // The five lighter colours on a light ground, in every theme; nothing by night.
        val light = listOf("orange", "pink", "gold", "green", "sky")
        val allowed = GridGround.entries.filter { !it.isDark }.flatMap { ground -> light.map { "$ground.$it" } }.toSet()
        assertTrue(allowed.containsAll(deepened), "unexpected deepening: $deepened")
    }

    // 3:1 by day, where white is kept wherever it holds, and 4.5:1 by night.
    @Test
    fun anInitialReadsOnItsPersonsColour_everyRosterColor_everyGround() {
        for (ground in GridGround.entries) {
            val dark = mutableListOf<String>()
            for (identity in IdentityRoster.colors) {
                val color = ground.rosterColor(identity)
                val ink = ground.initialInk(color)
                assertTrue(contrast(ink, color) >= if (ground.isDark) 4.5 else 3.0, "$ground ${identity.name}: initial")
                if (ink != ground.tokens.cell) dark += identity.name
            }
            assertEquals(if (ground.isDark) emptyList() else listOf("orange", "gold", "sky"), dark, "$ground")
        }
    }

    @Test
    fun outlinedIsFilledForYouAndOutlinedForThem_paintOrdering() {
        // A friend's square carries no coat in the outlined style; rims order by weight.
        assertEquals(0f, BoardMarkStyle.OUTLINED.teammateAlpha)
        assertTrue(BoardPaint.CURSOR_RIM_DP > BoardPaint.WORD_RIM_DP)
        assertTrue(BoardPaint.TEAMMATE_RIM_DP > BoardPaint.TEAMMATE_WORD_RIM_DP)
    }

    // The coats (both styles)

    @Test
    fun inkStaysLegibleOnEveryCoat_bothStyles_everyRosterColor_everyGround() {
        // The letter you are typing sits on the cursor coat; letters in your word and on a friend's
        // square sit on theirs. AA for text holds on every one.
        for (style in BoardMarkStyle.entries) {
            for (ground in GridGround.entries) {
                for (identity in IdentityRoster.colors) {
                    val color = ground.rosterColor(identity)
                    val coats = listOf(
                        "cursor" to style.cursorAlpha,
                        "word" to style.wordAlpha,
                        "friend" to style.teammateAlpha,
                        "cross-reference" to style.crossReferenceAlpha,
                    )
                    for ((name, alpha) in coats) {
                        val coat = composite(color, ground.board.cell, alpha.toDouble())
                        assertTrue(
                            contrast(ground.tokens.ink, coat) >= 4.5,
                            "$style $ground ${identity.name}: ink vs $name coat",
                        )
                    }
                }
            }
        }
    }

    @Test
    fun graphiteHoldsThreeToOneOnTheSquareAndEveryWideCoat_bothStyles_everyRosterColor_everyGround_D33() {
        // A pencil letter is softer than ink, never faint: WCAG's 3:1 floor on the open square, the
        // check coat, and every coat that spans more than the square you are on (your word, a friend's
        // square, a cross-reference). The cursor's own coat is the one place it dips under (measured
        // and reported, not asserted), the square your eyes are already on.
        for (ground in GridGround.entries) {
            assertTrue(contrast(ground.graphite, ground.board.cell) >= 3, "$ground: graphite vs cell")
            assertTrue(contrast(ground.graphite, ground.board.check) >= 3, "$ground: graphite vs check coat")
            for (style in BoardMarkStyle.entries) {
                for (identity in IdentityRoster.colors) {
                    val color = ground.rosterColor(identity)
                    for ((name, alpha) in listOf(
                        "word" to style.wordAlpha,
                        "friend" to style.teammateAlpha,
                        "cross-reference" to style.crossReferenceAlpha,
                    )) {
                        val coat = composite(color, ground.board.cell, alpha.toDouble())
                        assertTrue(contrast(ground.graphite, coat) >= 3, "$style $ground ${identity.name}: graphite vs $name coat")
                    }
                }
            }
        }
    }

    @Test
    fun coatsOrderCursorOverWordOverCrossReference_bothStyles() {
        for (style in BoardMarkStyle.entries) {
            assertTrue(style.cursorAlpha > style.wordAlpha, "$style")
            assertTrue(style.wordAlpha > style.crossReferenceAlpha, "$style")
        }
    }

    // WCAG 2.x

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
