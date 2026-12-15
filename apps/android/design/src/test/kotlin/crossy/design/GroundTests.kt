package crossy.design

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Mirrors apps/ios/Tests/CrossyDesignTests/GroundTests.swift. Pins the two ground token sets
// against the apps/ios/DESIGN.md §5 tables (ID-6: one app, two grounds, no third identity).
class GroundTests {
    @Test
    fun studioTokens_matchDesignTable_ID6() {
        assertEquals(0xF2F1EC, Ground.studio.canvas.rgb24)
        assertEquals(0xFFFFFF, Ground.studio.cell.rgb24)
        assertEquals(0x1D1B18, Ground.studio.ink.rgb24)
        assertEquals(0x1B1A17, Ground.studio.block.rgb24)
        assertEquals(0xD9D6CD, Ground.studio.gridLine.rgb24)
        assertEquals(0x8B877D, Ground.studio.number.rgb24)
    }

    @Test
    fun observatoryTokens_matchDesignTable_ID6() {
        // Moonlight (owner, 2026-12-15): one cool family, the gold lamp the only warm thing.
        assertEquals(0x0E1017, Ground.observatory.canvas.rgb24)
        assertEquals(0x14171E, Ground.observatory.cell.rgb24)
        assertEquals(0xE8EBF1, Ground.observatory.ink.rgb24)
        assertEquals(0x0A0910, Ground.observatory.block.rgb24)
        assertEquals(0x21252D, Ground.observatory.gridLine.rgb24)
        assertEquals(0x70757E, Ground.observatory.number.rgb24)
    }

    // DESIGN.md §5: Observatory recesses blocks darker than the canvas; Studio raises cells
    // lighter than the canvas. Pins the relationships the prose promises, not just the raw
    // values.
    @Test
    fun groundRelationships_ID6() {
        assertTrue(
            Ground.observatory.block.rgb24 < Ground.observatory.canvas.rgb24,
            "Observatory blocks must recess darker than the canvas",
        )
        assertTrue(
            Ground.studio.cell.rgb24 > Ground.studio.canvas.rgb24,
            "Studio cells sit lighter than the bone canvas",
        )
    }

    // DESIGN.md §5 "Room silhouettes": the room-card face paints in its own tones, apart from
    // the board's, so the dark ground can light the open squares without moving the board.
    // Studio keeps the light board's paint and its 0.45 dim, pixel-identical.
    @Test
    fun studioSilhouette_keepsTheLightBoardPaint_ID6() {
        val tones = Ground.studioSilhouette
        assertEquals(0xFFFFFF, tones.open.rgb24)
        assertEquals(0x1B1A17, tones.block.rgb24)
        assertEquals(0xD9D6CD, tones.line.rgb24)
        assertEquals(0.45, tones.terminalOpacity)
    }

    @Test
    fun observatorySilhouette_matchesDesignTable_ID6() {
        val tones = Ground.observatorySilhouette
        assertEquals(0x9DA5B3, tones.open.rgb24)
        assertEquals(0x0A0910, tones.block.rgb24)
        assertEquals(0x878E9A, tones.line.rgb24)
        assertEquals(0.5, tones.terminalOpacity)
    }

    // apps/ios/DESIGN.md §5 "The board's own tones": the solving board paints from BoardTokens,
    // apart from the surfaces. Studio's board is its surface set unchanged; Observatory's lifts the
    // open squares and sinks the blocks so the pattern holds in the dark.
    @Test
    fun studioBoardTokens_areTheLightBoardUnchanged_ID6() {
        val board = Ground.studioBoard
        assertEquals(0xFFFFFF, board.cell.rgb24)
        assertEquals(0x1B1A17, board.block.rgb24)
        assertEquals(0xD9D6CD, board.gridLine.rgb24)
        assertEquals(0x8B877D, board.number.rgb24)
        assertEquals(0xF5DAD6, board.check.rgb24)
    }

    @Test
    fun observatoryBoardTokens_matchDesignTable_ID6() {
        val board = Ground.observatoryBoard
        assertEquals(0x303640, board.cell.rgb24)
        assertEquals(0x040408, board.block.rgb24)
        assertEquals(0x474D59, board.gridLine.rgb24)
        assertEquals(0x9FA6B3, board.number.rgb24)
        assertEquals(0x67333A, board.check.rgb24)
    }

    @Test
    fun surfaceTokensDoNotMoveWithTheBoard_ID6() {
        // App-wide surfaces keep their values: cards, settings groups and sheets never follow a
        // board retune.
        assertEquals(0x14171E, Ground.observatory.cell.rgb24)
        assertEquals(0x21252D, Ground.observatory.gridLine.rgb24)
        assertEquals(0x70757E, Ground.observatory.number.rgb24)
    }
}
