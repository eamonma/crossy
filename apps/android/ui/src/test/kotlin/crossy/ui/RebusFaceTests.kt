// The type ladder (design/solve/REBUS.md R20 to R22), twin of apps/web/src/ui/rebusFace.ts: how a
// square's letters sit at rest in the board's 36-unit square. One line to four letters, two from five
// with the longer on top, every rung on the single glyph's visual centre, every line inside the ink
// width and between the clue number and the square's foot, and a friend's puck narrowing the width.

package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class RebusFaceTests {
    private val ten = "ABCDEFGHIJ"
    private fun value(length: Int) = ten.take(length)

    /** The block's visual centre: the first line's cap top and the last line's baseline, halved. */
    private fun centre(face: RebusFace.Face): Float =
        (face.baselines.first() - face.size * RebusFace.CAP_HEIGHT + face.baselines.last()) / 2f

    @Test
    fun `the rungs, in square units on the full width, R20`() {
        val sizes = (1..10).map { RebusFace.of(value(it)).size }
        assertEquals(listOf(24f, 17f, 14f, 11.5f, 11f, 11f, 10f, 10f, 9.2f, 9.2f), sizes)
    }

    @Test
    fun `one line to four letters, two from five, the longer on top, R20`() {
        assertEquals(listOf("H"), RebusFace.of("H").lines)
        assertEquals(listOf("STAR"), RebusFace.of("STAR").lines)
        assertEquals(listOf("HEA", "RT"), RebusFace.of("HEART").lines)
        assertEquals(listOf("ABC", "DEF"), RebusFace.of(value(6)).lines)
        assertEquals(listOf("ABCD", "EFG"), RebusFace.of(value(7)).lines)
        assertEquals(listOf("ABCDE", "FGHIJ"), RebusFace.of(ten).lines)
    }

    @Test
    fun `one letter is the glyph, 24 units on the 32 baseline, R20`() {
        val face = RebusFace.of("A")
        assertEquals(24f, face.size)
        assertEquals(listOf(32f), face.baselines)
        assertEquals(18f, face.x)
    }

    @Test
    fun `every rung shares the single glyph's visual centre, so letters never jump, R20`() {
        val glyph = centre(RebusFace.of("A"))
        for (n in 1..10) assertEquals(glyph, centre(RebusFace.of(value(n))), 0.001f, "$n letters")
        for (n in 1..10) {
            assertEquals(RebusFace.BOARD_CENTRE, centre(RebusFace.of(value(n), centre = RebusFace.BOARD_CENTRE)), 0.001f, "$n on the board")
        }
    }

    @Test
    fun `small capitals take about three percent tracking, R20`() {
        assertEquals(0.03f, RebusFace.TRACKING)
    }

    @Test
    fun `every line fits the ink width at every length, full and narrow, R21 R22`() {
        for (narrow in listOf(false, true)) {
            val width = if (narrow) RebusFace.NARROW_INK_WIDTH else RebusFace.INK_WIDTH
            for (n in 2..10) {
                val face = RebusFace.of(value(n), narrow = narrow)
                val widest = face.lines.maxOf { it.length } * RebusFace.CAP_ADVANCE * face.size
                assertTrue(widest <= width + 0.001f, "$n letters, narrow $narrow: $widest over $width")
            }
        }
    }

    @Test
    fun `every line stands under the clue number and above the foot, R21`() {
        for (centre in listOf(RebusFace.SPEC_CENTRE, RebusFace.BOARD_CENTRE)) {
            for (n in 1..10) {
                val face = RebusFace.of(value(n), centre = centre)
                val capTop = face.baselines.first() - face.size * RebusFace.CAP_HEIGHT
                assertTrue(capTop >= GridModule.NUMBER_BASELINE, "$n letters at $centre: cap top $capTop")
                assertTrue(face.baselines.last() <= GridModule.UNIT - 2f, "$n letters at $centre: foot")
            }
        }
    }

    @Test
    fun `on the board every line clears the pencil underline, R21 D33`() {
        for (n in 1..10) {
            val face = RebusFace.of(value(n), centre = RebusFace.BOARD_CENTRE)
            assertTrue(face.baselines.last() <= PencilMark.UNDERLINE_TOP, "$n letters")
        }
    }

    @Test
    fun `a friend's puck narrows a rebus and sets it toward the start, a single letter unmoved, R22`() {
        assertEquals(13.5f, RebusFace.of("HEART", narrow = true).x)
        assertEquals(18f, RebusFace.of("HEART").x)
        // Clear of the puck, which begins at x 25.
        assertTrue(RebusFace.of("HEART", narrow = true).x + RebusFace.NARROW_INK_WIDTH / 2f <= 25f)
        assertEquals(18f, RebusFace.of("A", narrow = true).x)
        assertEquals(24f, RebusFace.of("A", narrow = true).size)
        assertTrue(RebusFace.of("STAR", narrow = true).size < RebusFace.of("STAR").size)
    }

    @Test
    fun `an empty value draws nothing`() {
        assertEquals(emptyList<String>(), RebusFace.of("").lines)
    }
}
