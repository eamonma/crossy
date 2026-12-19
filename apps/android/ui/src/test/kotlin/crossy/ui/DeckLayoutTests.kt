// Deck geometry (ID-4; design/solve/UX.md, Home Row), twin of apps/ios DeckLayoutTests. The math is
// pure so the layout is pinned headlessly: the top row and the specials row fill the deck width
// exactly, the home row centres inside it, the key set is the full alphabet plus backspace and the
// rebus key, and the verb row (reaction key, previous, the direction bar, next, pencil) fills the row.
package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class DeckLayoutTests {
    /** Android deck widths (the screen less two 12 dp insets), a non-integral one included. */
    private val widths = listOf(336f, 360f, 388f, 400.5f, 424f)

    @Test
    fun `the top row's ten keys and nine gaps fill the deck width exactly, ID-4`() {
        for (w in widths) assertEquals(w, DeckLayout.rowWidth(0, w), 0.001f)
    }

    @Test
    fun `the specials row, rebus, seven letters and backspace, fills the width exactly, ID-4`() {
        for (w in widths) assertEquals(w, DeckLayout.rowWidth(2, w), 0.001f)
    }

    @Test
    fun `the home row's nine keys sit inside the width, centred by the view`() {
        for (w in widths) assertTrue(DeckLayout.rowWidth(1, w) < w)
    }

    @Test
    fun `the keys cover the alphabet once, rebus leading and backspace trailing`() {
        val rows = DeckLayout.LETTER_ROWS.indices.map { DeckLayout.keys(it) }
        assertEquals(DeckKey.Rebus, rows[2].first())
        assertEquals(DeckKey.Backspace, rows[2].last())
        val letters = rows.flatten().filterIsInstance<DeckKey.Letter>().map { it.character }
        assertEquals(26, letters.size)
        assertEquals(('A'..'Z').toSet(), letters.toSet())
    }

    @Test
    fun `the deck is four rows on the class's pitch, Home Row`() {
        assertEquals(194f, DeckLayout.deckHeight(SolveClassMetrics.of(SolveDeviceClass.COMPACT)))
        assertEquals(221f, DeckLayout.deckHeight(SolveClassMetrics.of(SolveDeviceClass.STANDARD)))
        assertEquals(236f, DeckLayout.deckHeight(SolveClassMetrics.of(SolveDeviceClass.LARGE)))
    }

    @Test
    fun `the verb row runs reaction, previous, direction, next, pencil, D33`() {
        assertEquals(
            listOf(VerbKey.REACT, VerbKey.PREVIOUS_CLUE, VerbKey.DIRECTION, VerbKey.NEXT_CLUE, VerbKey.PENCIL),
            DeckLayout.VERB_KEYS,
        )
    }

    /** The reaction and pencil keys keep the specials' width, so they stack under REBUS and
     *  backspace; previous and next are 1.7 of it (owner, 2026-12-06); the bar takes what is left. */
    @Test
    fun `the verb row's keys fill the width exactly, D33`() {
        assertEquals(1.7f, DeckLayout.VERB_ARROW_RATIO)
        for (w in widths) {
            val special = DeckLayout.specialKeyWidth(w)
            assertEquals(special, DeckLayout.verbKeyWidth(w))
            assertEquals(special, DeckLayout.pencilKeyWidth(w))
            assertEquals(special * 1.7f, DeckLayout.verbArrowWidth(w), 0.001f)
            assertEquals(
                w,
                DeckLayout.verbKeyWidth(w) + DeckLayout.verbArrowWidth(w) * 2 + DeckLayout.directionBarWidth(w) +
                    DeckLayout.pencilKeyWidth(w) + DeckLayout.KEY_SPACING * 4,
                0.001f,
            )
        }
    }

    @Test
    fun `a special key is one and a half units plus half a gap`() {
        for (w in widths) {
            assertEquals(DeckLayout.keyWidth(w) * 1.5f + DeckLayout.KEY_SPACING * 0.5f, DeckLayout.specialKeyWidth(w), 0.001f)
        }
    }
}
