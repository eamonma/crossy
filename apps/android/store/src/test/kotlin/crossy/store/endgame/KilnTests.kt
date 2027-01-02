// The board fired late (owner ruling 2026-12-19, ENDGAME.md 5.9): at the finish the board turns to
// bisque; through the reveal each title glazes its own squares at the name; under the closing line
// the rest glazes in one wave; then the board rests on the flat mosaic with the titles' squares kept
// glazed. The quiet phone's plain state is the bisque. Pure, so the rules run on CI.

package crossy.store.endgame

import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class KilnTests {
    // A 5 by 5 with two blocks, the corners top right and bottom left.
    private val board = Kiln.Board(5, 5, setOf(4, 20))
    private val squares = (0 until 25).filter { it !in board.blocks }
    private fun owner(cell: Int): String? = if (cell in board.blocks) null else listOf("ana", "ben", "cy")[cell % 3]

    private fun said(kind: String, users: List<String>, cells: List<Int>) =
        SaidTitle(WireTitle(kind, users, 10.0, cells, WireSentence("$kind.name", emptyMap()), WireSentence("$kind.line", emptyMap())), "The $kind", "For something.")

    private val members = listOf("ana", "ben", "cy")
    private val titles = listOf(
        said("sprinter", listOf("ana"), listOf(0, 1, 2, 3)),
        said("all-hands", emptyList(), listOf(10, 11, 12)),
        said("seesaw", listOf("ben", "cy"), listOf(5, 6, 7)),
    )
    private val seq = Reveal.sequence(titles, members, false, Reveal.BEAT, "We solved the puzzle.", "nine minutes")!!
    private val closing = seq.cards.last()
    private fun stage(t: Double, reduced: Boolean = false) = Kiln.stage(board, seq, t, ::owner, reduced)
    private fun quiet(t: Double, reduced: Boolean = false) = Kiln.quiet(board, seq, t, ::owner, reduced)
    private fun Kiln.Frame.at(cell: Int): Kiln.Tile? = (under + over).lastOrNull { it.cell == cell }

    // The finish

    @Test
    fun theFinishTurnsEverySquareToBisqueAndEveryBlockToInk_firedLate() {
        val end = Kiln.F0 + Kiln.waveLength(Kiln.SPREAD) + 0.01
        val tiles = Kiln.finish(board, end, reduced = false)
        assertEquals(25, tiles.size)
        for (t in tiles) {
            assertEquals(0.0, t.lift, 1e-9)
            assertEquals(1.0, t.opacity, 1e-9)
            if (t.cell in board.blocks) {
                assertEquals(Kiln.Coat.Ink, t.coat)
                assertEquals(1.0, t.glaze, 1e-9)
            } else {
                assertEquals(0.0, t.glaze, 1e-9, "a square stays clay: no one's colour")
            }
        }
    }

    @Test
    fun theFinishsWaveRunsFromTheTopLeft_andLiftsEachTileOnce() {
        val start0 = Kiln.delay(0, board, Kiln.SPREAD, false)
        val start24 = Kiln.delay(24, board, Kiln.SPREAD, false)
        assertTrue(start0 < start24)
        // Before the wave nothing shows; at its height a tile is up.
        assertTrue(Kiln.finish(board, 0.0, false).all { it.opacity == 0.0 })
        val mid = Kiln.finish(board, Kiln.F0 + start0 + Kiln.RISE, false).first { it.cell == 0 }
        assertTrue(mid.lift > 0.5, "up at the top of its rise")
        for (since in generateSequence(0.0) { it + 0.02 }.takeWhile { it < 4.0 }) {
            for (t in Kiln.finish(board, since, false)) assertTrue(t.lift in 0.0..1.0)
        }
    }

    @Test
    fun underReduceMotionTheFinishHasNoWave_everySquareTurnsAtOnce() {
        for (since in generateSequence(0.0) { it + 0.05 }.takeWhile { it < 3.0 }) {
            val tiles = Kiln.finish(board, since, reduced = true)
            assertTrue(tiles.all { it.lift == 0.0 && it.turn == 0.0 }, "nothing lifts or turns")
            assertEquals(1, tiles.map { it.opacity }.distinct().size, "no wave: one moment for all at $since")
        }
        assertTrue(Kiln.finish(board, Kiln.F0 + 0.31, true).all { it.opacity == 1.0 })
    }

    // Through the titles

    @Test
    fun aTitleGlazesItsOwnSquaresAtTheName_andTheyStayGlazed_firedLate() {
        val first = seq.cards[0]
        val second = seq.cards[1]
        // Before its name: clay.
        val before = stage(first.step(Reveal.Step.BEAT)!!.start + 0.1)
        assertTrue(listOf(0, 1, 2, 3).all { (before.at(it)?.glaze ?: 0.0) == 0.0 }, "no colour before the name")
        // Its card gone, its squares rest glazed under the next.
        val later = stage(second.start + 0.2)
        for (c in listOf(0, 1, 2, 3)) {
            val tile = later.at(c)!!
            assertEquals(Kiln.Coat.Worn(listOf("ana")), tile.coat)
            assertEquals(1.0, tile.glaze, 1e-9)
            assertEquals(0.0, tile.lift, 1e-9)
        }
        // Everything else is still clay, the blocks ink.
        for (c in squares - setOf(0, 1, 2, 3)) assertEquals(0.0, later.at(c)!!.glaze, 1e-9, "square $c")
        for (c in board.blocks) assertEquals(Kiln.Coat.Ink, later.at(c)!!.coat)
    }

    @Test
    fun theRoomsMomentGlazesNoOne_ruling51() {
        val third = seq.cards[2]
        val f = stage(third.start + 0.2)
        for (c in listOf(10, 11, 12)) assertEquals(0.0, f.at(c)!!.glaze, 1e-9, "the room's squares stay clay")
    }

    @Test
    fun theCardsOwnSquaresLiftOutOfTheBoardWhileItIsUp() {
        val second = seq.cards[1]
        val t = second.step(Reveal.Step.DEED)!!.start + 0.5
        val f = stage(t)
        assertTrue(f.under.none { it.cell in listOf(10, 11, 12) }, "lifted out of the board under")
        assertTrue(f.over.filter { it.cell in listOf(10, 11, 12) }.all { it.lift > 0 })
    }

    // The closing wave and rest

    @Test
    fun underTheClosingLineTheRestGlazesInOneWave_eachInItsSolversThinGlaze() {
        val settled = closing.start + Kiln.CLOSING_AT + Kiln.waveLength(Kiln.SPREAD * Kiln.CLOSING_SPREAD)
        assertTrue(settled < seq.restAt, "the wave settles before rest")
        val f = stage(settled + 0.01)
        for (c in squares) {
            val tile = f.at(c)!!
            when (c) {
                in listOf(0, 1, 2, 3) -> assertEquals(Kiln.Coat.Worn(listOf("ana")), tile.coat)
                in listOf(5, 6, 7) -> assertEquals(Kiln.Coat.Worn(listOf("ben", "cy")), tile.coat)
                else -> assertEquals(Kiln.Coat.Own(owner(c)), tile.coat, "square $c")
            }
            assertEquals(1.0, tile.glaze, 1e-9)
            assertEquals(0.0, tile.lift, 1e-9)
        }
        // Mid wave, the top left has glazed before the bottom right.
        val mid = stage(closing.start + Kiln.CLOSING_AT + 0.9)
        assertTrue(mid.at(8)!!.glaze > mid.at(24)!!.glaze)
    }

    @Test
    fun atRestTheBoardIsTheFlatMosaicWithTheTitlesSquaresKeptGlazed_notAGlazedBoard() {
        val done = seq.restAt + Reveal.REST_IN
        val f = stage(done)
        val shown = (f.under + f.over).filter { it.opacity > 0 }.map { it.cell }.toSet()
        assertEquals(setOf(0, 1, 2, 3, 5, 6, 7), shown, "only the titles' squares stay porcelain")
        for (t in f.under.filter { it.cell in shown }) assertEquals(1.0, t.opacity, 1e-9)
        // Halfway into rest, the rest of the porcelain is going.
        val half = stage(seq.restAt + Reveal.REST_IN / 2)
        assertTrue(half.at(13)!!.opacity in 0.01..0.99)
    }

    // The quiet phone

    @Test
    fun theQuietPhoneStaysBisqueUntilTheTVsRevealEnds_noOnesColour_ruling52() {
        var t = 0.0
        while (t < seq.restAt) {
            val f = quiet(t)
            assertTrue((f.under + f.over).all { it.coat == Kiln.Coat.Clay || it.coat == Kiln.Coat.Ink || it.glaze == 0.0 }, "plain at $t")
            assertTrue(f.over.isEmpty(), "nothing lifts while the TV stages")
            t += 0.05
        }
    }

    @Test
    fun thenTheQuietPhoneGlazesInOneWave_andRestsOnTheMosaicWithTheTitlesGlazed() {
        val settled = seq.restAt + Kiln.waveLength(Kiln.SPREAD)
        val f = quiet(settled + 0.01)
        assertEquals(Kiln.Coat.Worn(listOf("ana")), f.at(0)!!.coat)
        assertEquals(Kiln.Coat.Own(owner(13)), f.at(13)!!.coat)
        assertTrue((f.under + f.over).all { it.glaze == 1.0 })
        val end = Kiln.quietEnd(seq)
        assertEquals(settled + Reveal.REST_IN, end, 1e-9)
        val rest = quiet(end)
        assertEquals(setOf(0, 1, 2, 3, 5, 6, 7), (rest.under + rest.over).filter { it.opacity > 0 }.map { it.cell }.toSet())
        assertFalse(quiet(seq.restAt + 0.3).over.any { it.lift > Kiln.DIP + 1e-9 }, "a dip, not a rise")
    }
}
