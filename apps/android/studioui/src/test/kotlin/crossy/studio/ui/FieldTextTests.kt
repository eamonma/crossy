package crossy.studio.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class FieldTextTests {
    @Test
    fun whatComesBackWhileMoreIsTypedChangesNothing() {
        val field = FieldText("")
        for (text in listOf("P", "Pe", "Pet")) field.typed(text)
        assertFalse(field.heard("P"))
        assertFalse(field.heard("Pet"))
        assertEquals("Pet", field.text)
    }

    /** A keyboard with an Enter key writes a line end, and a clue is one line. */
    @Test
    fun enterIsNotALetter_andPastedLinesAreOne() {
        val field = FieldText("It runs")
        assertTrue(field.isEnter("It runs\n"))
        assertTrue(field.isEnter("It\n runs"))
        assertFalse(field.isEnter("It runs "))
        assertFalse(field.isEnter("It runs\non rails"))
        assertEquals("It runs on rails", FieldText.oneLine("It runs\non rails"))
    }

    /** The desk skips what it was told when more came after, and answers for the last. */
    @Test
    fun anUndoReplacesWhatIsThere() {
        val field = FieldText("Pet")
        field.typed("Pet s")
        assertFalse(field.heard("Pet s"))
        assertTrue(field.heard("Pet"))
        assertEquals("Pet", field.text)
        field.typed("Pets")
        assertFalse(field.heard("Pets"))
    }

    @Test
    fun theSameWordsAgainAreNoNews() {
        val field = FieldText("Pet")
        assertFalse(field.heard("Pet"))
        field.typed("Pe")
        field.typed("Pet")
        assertFalse(field.heard("Pe"))
        assertFalse(field.heard("Pet"))
        assertTrue(field.heard("Pe"))
    }
}
