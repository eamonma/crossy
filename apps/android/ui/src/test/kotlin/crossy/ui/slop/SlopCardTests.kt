// The scratch card: what is under the foil, when it may change, and who takes the foil off. The twin of iOS
// SlopCoverTests, with the clock in the test's hand.

package crossy.ui.slop

import androidx.compose.ui.geometry.Offset
import crossy.slop.SlopScenes
import crossy.slop.SlopSuit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SlopCardTests {
    private val scenes = SlopScenes.of(SlopSuit.FINDING)
    private val first = SlopUnder.Joke("a1", scenes.now)
    private val second = SlopUnder.Joke("a1", scenes.next(SlopSuit.FINDING).now)
    private val board = SlopUnder.Board("a1")
    private val card = SlopCard()

    /** Runs for [seconds] in short steps, and says how many times another joke was asked for. */
    private fun run(seconds: Double, next: SlopUnder, tried: Int? = null): Int =
        (1..(seconds / 0.02).toInt()).count { card.step(0.02f, next, tried) }

    /** A finger over the whole of the window. */
    private fun scratchAll() {
        for (row in 0..8) card.scratch(Offset(0f, row / 8f), Offset(1f, row / 8f), 0.16f)
    }

    @Test
    fun `the first joke is under its sheet before anybody looks`() {
        card.step(0f, first, null)
        assertEquals(first, card.standing)
        assertEquals(1f, card.fresh)
        assertEquals(0f, card.gone)
    }

    @Test
    fun `the next picture comes in only once a whole sheet is over the last`() {
        run(0.1, first)
        scratchAll()
        card.step(0.02f, second, null)
        assertTrue(card.fresh < 1f)
        assertEquals("the last one stays while the sheet comes down", first, card.standing)
        run(0.5, second)
        assertEquals(second, card.standing)
        assertEquals(0f, card.share)
    }

    @Test
    fun `half of the foil gone, the rest goes, and another joke is asked for a little later`() {
        run(0.1, first)
        scratchAll()
        assertTrue(card.share > 0.9f)
        assertEquals(0, run(1.9, first))
        assertEquals(1f, card.gone)
        assertTrue(card.isOff)
        assertEquals(1, run(1.0, first))
    }

    @Test
    fun `with nobody's hand on the foil he takes it off himself`() {
        run(3.0, first)
        assertNull(card.hand)
        assertEquals(0f, card.share)
        run(0.6, first)
        assertTrue(card.hand != null)
        run(1.6, first)
        assertNull(card.hand)
        assertTrue(card.isOff)
    }

    @Test
    fun `a finger on the foil keeps him away`() {
        run(3.0, first)
        card.scratch(Offset(0.4f, 0.4f), Offset(0.5f, 0.4f), 0.1f)
        run(3.0, first)
        assertNull(card.hand)
    }

    @Test
    fun `while patterns are tried he runs to where the next one is, once for each`() {
        run(0.1, board, tried = 1)
        assertTrue(card.hand != null)
        run(1.0, board, tried = 1)
        val stands = card.hand!!.at
        val bare = card.share
        assertTrue(bare > 0f)
        run(1.0, board, tried = 1)
        assertEquals("on the board he stays where he has got to", stands, card.hand!!.at)
        assertEquals(bare, card.share)
        run(1.0, board, tried = 2)
        assertTrue(card.share > bare)
        assertFalse("the foil stays on until the pattern is final", card.isOff)
        assertEquals(0, run(5.0, board, tried = 2))
    }

    @Test
    fun `nothing is scratched off a sheet that has gone, or is still coming down`() {
        run(0.1, first)
        card.leave()
        run(1.0, first)
        assertFalse(card.scratch(Offset(0.2f, 0.2f), Offset(0.8f, 0.2f), 0.1f))
        card.step(0.02f, second, null)
        assertFalse(card.scratch(Offset(0.2f, 0.2f), Offset(0.8f, 0.2f), 0.1f))
    }

    @Test
    fun `with no foil wanted, what everybody saw is what the next sheet is laid over`() {
        card.bare(first)
        assertTrue(card.isOff)
        card.step(0.02f, second, null)
        assertEquals(first, card.standing)
        run(0.5, second)
        assertEquals(second, card.standing)
    }
}
