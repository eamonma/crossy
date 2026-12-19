// The keys' effect on the room's input (design/solve/ACCESSIBILITY.md A8), twin of apps/ios
// HardwareKeyModelTests: the rules the vectors do not reach. An arrow across the axis toggles in place
// (root DESIGN.md section 5, the web's arrow()), a terminal room stays explorable while it refuses
// mutation (the web's frozen rule), the rebus field keeps the keys, a held Delete never crosses into
// the previous word (17.6), and the room's own surfaces (the fan, the clue list) are the room's to
// close. SolveKeys is the one path both the deck and a hardware keyboard take.
package crossy.ui

import crossy.store.BoardNavigation
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SolveKeysTests {
    /** The vector 5x4: blocks at 2, 6, 13. */
    private val puzzle = BoardNavigation.Geometry(cols = 5, rows = 4, blocks = setOf(2, 6, 13))

    /** A room in miniature: the board's fills, the cursor, the mode, and what reached the wire. */
    private class Harness(
        val geometry: BoardNavigation.Geometry,
        var prefs: BoardNavigation.NavigationPrefs = BoardNavigation.NavigationPrefs.DEFAULT,
    ) {
        var filled = mutableSetOf<Int>()
        var frozen = false
        var selection = GridSelection(0, isAcross = true)
        var mode = KeyMode()
        val places = mutableListOf<Triple<Int, String, Boolean>>()
        val clears = mutableListOf<Int>()

        fun perform(action: HardwareKeyAction): Boolean {
            val step = SolveKeys.perform(action, InputEnv(geometry, filled.toSet(), selection, frozen, prefs), mode)
            for (m in step.writes) when (m) {
                is GridMutation.Place -> { places.add(Triple(m.cell, m.value, step.pencilWrite)); filled.add(m.cell) }
                is GridMutation.Clear -> { clears.add(m.cell); filled.remove(m.cell) }
            }
            selection = step.selection
            mode = step.mode
            return step.handled
        }

        fun key(key: HardwareKey, shift: Boolean = false): Boolean {
            val action = HardwareKeyMap.action(
                HardwareKeyPress(key, shift = shift, ctrl = false, alt = false, meta = false),
                HardwareKeyContext(rebusOpen = mode.rebusBuffer != null),
            ) ?: return false
            return perform(action)
        }
    }

    @Test
    fun `an arrow across the axis toggles in place, never moves, design 5`() {
        val h = Harness(puzzle)
        h.selection = GridSelection(7, isAcross = true)
        h.key(HardwareKey.Down)
        assertEquals(GridSelection(7, isAcross = false), h.selection)
        h.key(HardwareKey.Left)
        assertEquals(GridSelection(7, isAcross = true), h.selection)
        assertTrue(h.places.isEmpty() && h.clears.isEmpty())
    }

    @Test
    fun `an arrow along the axis is the engine's single-cell advance, every cell both headings`() {
        for (cell in 0 until 20) {
            if (cell in puzzle.blocks) continue
            for ((key, across, forward) in listOf(
                Triple(HardwareKey.Right, true, true),
                Triple(HardwareKey.Left, true, false),
                Triple(HardwareKey.Down, false, true),
                Triple(HardwareKey.Up, false, false),
            )) {
                val h = Harness(puzzle)
                h.selection = GridSelection(cell, across)
                h.key(key)
                assertEquals(BoardNavigation.step(puzzle, across, cell, forward), h.selection.cell, "$key from $cell")
            }
        }
    }

    @Test
    fun `space clears a filled square and advances within the word, space-clear-advance`() {
        val h = Harness(puzzle)
        h.filled = mutableSetOf(0, 1)
        h.key(HardwareKey.Space)
        assertEquals(listOf(0), h.clears)
        assertEquals(GridSelection(1, isAcross = true), h.selection)
        h.key(HardwareKey.Space)
        assertEquals(listOf(0, 1), h.clears)
        assertEquals(GridSelection(1, isAcross = true), h.selection, "clamps")
    }

    @Test
    fun `space with the switch pref toggles in place and writes nothing, space-switch-direction`() {
        val h = Harness(puzzle, BoardNavigation.NavigationPrefs.DEFAULT.copy(space = BoardNavigation.Space.SWITCH_DIRECTION))
        h.filled = mutableSetOf(0)
        h.key(HardwareKey.Space)
        assertEquals(GridSelection(0, isAcross = false), h.selection)
        assertTrue(h.clears.isEmpty())
    }

    @Test
    fun `period toggles pencil and shift inverts one letter, D33`() {
        val h = Harness(puzzle)
        assertTrue(h.key(HardwareKey.Character(".")))
        assertTrue(h.mode.pencil)
        h.key(HardwareKey.Character("a"))
        h.key(HardwareKey.Character("B"), shift = true)
        h.selection = GridSelection(3, isAcross = true)
        assertTrue(h.key(HardwareKey.Character(".")))
        assertFalse(h.mode.pencil)
        h.key(HardwareKey.Character("c"))
        h.key(HardwareKey.Character("D"), shift = true)
        assertEquals(listOf("A", "B", "C", "D"), h.places.map { it.second })
        assertEquals(listOf(true, false, false, true), h.places.map { it.third })
    }

    @Test
    fun `the deck's keys write in the mode, D33`() {
        val h = Harness(puzzle)
        h.mode = KeyMode(pencil = true)
        h.perform(HardwareKeyAction.Deck(DeckKey.Letter('A')))
        assertEquals(listOf(Triple(0, "A", true)), h.places)
    }

    @Test
    fun `a terminal room refuses letters, space and backspace but arrows and tab move, INV-4`() {
        val h = Harness(puzzle)
        h.filled = mutableSetOf(0)
        h.frozen = true
        assertTrue(h.key(HardwareKey.Character("a")), "handled, so the system does not take it")
        assertTrue(h.key(HardwareKey.Space))
        assertTrue(h.key(HardwareKey.Backspace))
        assertTrue(h.places.isEmpty())
        assertTrue(h.clears.isEmpty())
        assertEquals(GridSelection(0, isAcross = true), h.selection)
        h.key(HardwareKey.Right)
        assertEquals(1, h.selection.cell)
        h.key(HardwareKey.Tab)
        assertNotEquals(1, h.selection.cell, "Tab still moves by word")
    }

    @Test
    fun `the rebus field grows with letters and digits, return commits one value`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.key(HardwareKey.Character("h"))
        h.key(HardwareKey.Character("e"))
        h.key(HardwareKey.Character("2"))
        assertEquals("HE2", h.mode.rebusBuffer)
        h.key(HardwareKey.Backspace)
        assertEquals("HE", h.mode.rebusBuffer)
        h.key(HardwareKey.Return)
        assertEquals(null, h.mode.rebusBuffer)
        assertEquals(listOf(Triple(0, "HE", false)), h.places)
    }

    @Test
    fun `the rebus field holds cursor keys, the entry never loses a keystroke`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.key(HardwareKey.Character("a"))
        for (key in listOf(HardwareKey.Right, HardwareKey.Down, HardwareKey.Tab, HardwareKey.Space)) {
            assertTrue(h.key(key), "$key is held, not passed to the system")
        }
        assertEquals("A", h.mode.rebusBuffer)
        assertEquals(GridSelection(0, isAcross = true), h.selection)
    }

    @Test
    fun `escape cancels the rebus field without placing anything`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.key(HardwareKey.Character("a"))
        assertTrue(h.key(HardwareKey.Escape))
        assertEquals(null, h.mode.rebusBuffer)
        assertTrue(h.places.isEmpty())
    }

    @Test
    fun `a held delete stops at the word's start, even with the crossing pref on, 17_6`() {
        // A 1x7 strip, block at 3: words 0-2 and 4-6.
        val strip = BoardNavigation.Geometry(cols = 7, rows = 1, blocks = setOf(3))
        val h = Harness(strip, BoardNavigation.NavigationPrefs.DEFAULT.copy(backspaceIntoPreviousWord = true))
        h.filled = mutableSetOf(0, 1, 2, 4, 5)
        h.selection = GridSelection(6, isAcross = true)
        var steps = 0
        while (h.perform(HardwareKeyAction.HeldBackspace) && steps < 10) steps++
        assertEquals(listOf(5, 4), h.clears)
        assertEquals(GridSelection(4, isAcross = true), h.selection)
        assertEquals(setOf(0, 1, 2), h.filled, "the previous word is untouched")
    }

    @Test
    fun `a held delete edits the rebus field and stops at empty, never leaving it`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.key(HardwareKey.Character("a"))
        assertTrue(h.perform(HardwareKeyAction.HeldBackspace))
        assertEquals("", h.mode.rebusBuffer)
        assertFalse(h.perform(HardwareKeyAction.HeldBackspace), "empty: the repeat ends")
        assertEquals("", h.mode.rebusBuffer)
    }

    @Test
    fun `the room's surfaces are the room's to close`() {
        val h = Harness(puzzle)
        assertFalse(h.perform(HardwareKeyAction.CloseFan))
        assertFalse(h.perform(HardwareKeyAction.CloseClueList))
    }
}
