package crossy.ui.hands

import crossy.design.IdentityRoster
import crossy.ui.BoardMarkStyle
import crossy.ui.CellFill
import crossy.ui.GridGround
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The colour a friend's hand is drawn in (D54), on every square it can stand on and both grounds.
class HandInksTests {
    private val grounds = listOf(GridGround.STUDIO, GridGround.OBSERVATORY)

    @Test
    fun aColourReadsOnEverySquareItCanStandOn() {
        for (ground in grounds) for (style in BoardMarkStyle.entries) for (viewer in IdentityRoster.colors) {
            val inks = HandInks(ground, style, ground.rosterColor(viewer))
            for (writer in IdentityRoster.colors) {
                val own = ground.rosterColor(writer)
                for (fill in CellFill.entries - CellFill.BLOCK) {
                    val paper = inks.paper(fill, friend = own, linked = style.linkedAlpha)
                    assertTrue(inks.on(paper, own).contrast(paper) >= HandPaint.FLOOR, "$writer on $fill")
                }
            }
        }
    }

    @Test
    fun aBareSquareTakesTheWebsitesColour_withNoMoreInk() {
        for (ground in grounds) for (writer in IdentityRoster.colors) {
            val own = ground.rosterColor(writer)
            assertEquals(own.mixed(ground.tokens.ink, HandPaint.INK), HandPaint.color(own, ground.board.cell, ground.tokens.ink))
        }
    }

    @Test
    fun aColourLostInItsSquareTurnsToInk() {
        val ink = GridGround.STUDIO.tokens.ink
        assertEquals(ink, HandPaint.color(ink, paper = ink, ink = ink))
    }
}
