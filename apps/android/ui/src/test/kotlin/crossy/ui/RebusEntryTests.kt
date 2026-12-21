// The rebus entry as pure state (design/solve/REBUS.md), twin of apps/web/src/input/rebus.ts. It opens
// holding the square's value, selected, so the first letter replaces it and Backspace clears it (R5).
// Letters grow it to the wire's cap of 10 and the eleventh is refused (R9). Backspace on an empty entry
// closes it (R15). A tap on the entry keeps the selected value to add to it (R18). Leaving writes its
// letters as one value, or nothing when it is empty or unchanged (R14, R16).

package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class RebusEntryTests {
    private fun grown(entry: RebusEntry, character: Char): RebusEntry =
        (RebusField.letter(entry, character) as RebusLetter.Grown).entry

    @Test
    fun `an empty square opens an empty entry, nothing selected, R5`() {
        val entry = RebusField.open(cell = 4, value = null)
        assertEquals(RebusEntry(cell = 4, seed = "", letters = "", selected = false), entry)
    }

    @Test
    fun `a filled square opens holding its value selected, R5`() {
        val entry = RebusField.open(cell = 4, value = "HEART")
        assertEquals("HEART", entry.letters)
        assertEquals("HEART", entry.seed)
        assertTrue(entry.selected)
    }

    @Test
    fun `the first letter replaces a selected value, R5`() {
        val entry = grown(RebusField.open(4, "HEART"), 's')
        assertEquals("S", entry.letters)
        assertFalse(entry.selected)
        assertEquals("ST", grown(entry, 't').letters)
    }

    @Test
    fun `backspace clears a selected value, as any text field does, R5`() {
        val entry = RebusField.backspace(RebusField.open(4, "HEART"))
        assertEquals("", entry?.letters)
        assertEquals(false, entry?.selected)
    }

    @Test
    fun `letters and digits grow it, ascii folded, anything else held, INV-1`() {
        var entry = RebusField.open(0, null)
        for (c in "he2") entry = grown(entry, c)
        assertEquals("HE2", entry.letters)
        assertEquals(entry, grown(entry, '!'))
        assertEquals(entry, grown(entry, 'é'))
    }

    @Test
    fun `the eleventh letter is refused, R9`() {
        var entry = RebusField.open(0, null)
        for (c in "ABCDEFGHIJ") entry = grown(entry, c)
        assertEquals(10, entry.letters.length)
        assertEquals(RebusLetter.Full, RebusField.letter(entry, 'K'))
        assertEquals(10, RebusField.CAP)
    }

    @Test
    fun `a selected ten-letter value is replaced, never refused, R5 R9`() {
        val entry = RebusField.letter(RebusField.open(0, "ABCDEFGHIJ"), 'K')
        assertEquals("K", (entry as RebusLetter.Grown).entry.letters)
    }

    @Test
    fun `backspace trims one letter, and on an empty entry closes it, R15`() {
        val entry = grown(grown(RebusField.open(0, null), 'A'), 'B')
        val trimmed = RebusField.backspace(entry)!!
        assertEquals("A", trimmed.letters)
        val emptied = RebusField.backspace(trimmed)!!
        assertEquals("", emptied.letters)
        assertNull(RebusField.backspace(emptied))
    }

    @Test
    fun `a tap on the entry keeps the selected value to add to it, R18`() {
        val kept = RebusField.keep(RebusField.open(0, "HE"))
        assertEquals("HE", kept.letters)
        assertFalse(kept.selected)
        assertEquals("HEA", grown(kept, 'A').letters)
    }

    @Test
    fun `leaving writes the letters as one value, R14`() {
        val entry = grown(grown(RebusField.open(3, "H"), 'O'), 'T')
        assertEquals(GridMutation.Place(3, "OT"), RebusField.write(entry))
    }

    @Test
    fun `an unchanged entry and an empty one write nothing, R14 R16`() {
        assertNull(RebusField.write(RebusField.open(3, "HEART")))
        assertNull(RebusField.write(RebusField.keep(RebusField.open(3, "HEART"))))
        assertNull(RebusField.write(RebusField.open(3, null)))
        assertNull(RebusField.write(RebusField.backspace(RebusField.open(3, "HEART"))!!))
    }
}
