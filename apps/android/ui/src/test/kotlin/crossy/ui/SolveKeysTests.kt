// The keys' effect on the room's input (design/solve/ACCESSIBILITY.md A8), twin of apps/ios
// HardwareKeyModelTests: the rules the vectors do not reach. An arrow across the axis toggles in place
// (root DESIGN.md section 5, the web's arrow()), a terminal room stays explorable while it refuses
// mutation (the web's frozen rule), a held Delete never crosses into the previous word (17.6), and the
// room's own surfaces (the fan, the clue list) are the room's to close. The rebus entry's keys and ways
// out (design/solve/REBUS.md R2 to R18) are pinned by R-number, twin of apps/web's rebusKeys tests.
// SolveKeys is the one path both the deck and a hardware keyboard take.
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
        val values = mutableMapOf<Int, String>()
        val filled: MutableSet<Int> get() = values.keys
        var frozen = false
        var selection = GridSelection(0, isAcross = true)
        var mode = KeyMode()
        val places = mutableListOf<Triple<Int, String, Boolean>>()
        val clears = mutableListOf<Int>()
        var full = 0

        fun env() = InputEnv(geometry, filled.toSet(), selection, frozen, prefs)

        fun fill(vararg cells: Int) = cells.forEach { values[it] = "X" }

        fun apply(step: KeyStep): Boolean {
            for (m in step.writes) when (m) {
                is GridMutation.Place -> { places.add(Triple(m.cell, m.value, step.pencilWrite)); values[m.cell] = m.value }
                is GridMutation.Clear -> { clears.add(m.cell); values.remove(m.cell) }
            }
            if (step.rebusFull) full++
            selection = step.selection
            mode = step.mode
            return step.handled
        }

        fun perform(action: HardwareKeyAction): Boolean = apply(SolveKeys.perform(action, env(), mode) { values[it] })

        fun key(key: HardwareKey, shift: Boolean = false): Boolean {
            val action = HardwareKeyMap.action(
                HardwareKeyPress(key, shift = shift, ctrl = false, alt = false, meta = false),
                HardwareKeyContext(rebusOpen = mode.rebus != null, canRebus = !frozen),
            ) ?: return false
            return perform(action)
        }

        fun type(text: String) = text.forEach { key(HardwareKey.Character(it.toString())) }

        val letters: String? get() = mode.rebus?.letters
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
        h.fill(0, 1)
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
        h.fill(0)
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
        h.fill(0)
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

    // MARK: Rebus (design/solve/REBUS.md)

    @Test
    fun `the rebus key opens an entry holding the square's value selected, R5`() {
        val h = Harness(puzzle)
        h.values[0] = "HE"
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        assertEquals(RebusEntry(cell = 0, seed = "HE", letters = "HE", selected = true), h.mode.rebus)
        h.type("s")
        assertEquals("S", h.letters, "the first letter replaces the selected value")
        assertTrue(h.places.isEmpty(), "nothing reaches the wire while composing")
    }

    @Test
    fun `backspace on a selected value clears it, R5`() {
        val h = Harness(puzzle)
        h.values[0] = "HE"
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.key(HardwareKey.Backspace)
        assertEquals("", h.letters)
        assertTrue(h.clears.isEmpty())
    }

    @Test
    fun `escape and insert open an entry when nothing else is open, R3`() {
        for (key in listOf(HardwareKey.Escape, HardwareKey.Insert)) {
            val h = Harness(puzzle)
            assertTrue(h.key(key), "$key is the board's")
            assertEquals(RebusEntry(0, "", "", false), h.mode.rebus, "$key opens")
        }
    }

    @Test
    fun `the eleventh letter is refused and says so, R9`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("abcdefghij")
        assertEquals(0, h.full)
        h.type("k")
        assertEquals("ABCDEFGHIJ", h.letters)
        assertEquals(1, h.full)
    }

    @Test
    fun `space is held and shift never makes a letter pencil inside an entry, R11`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("a")
        assertTrue(h.key(HardwareKey.Space), "Space is held, not the system's")
        h.key(HardwareKey.Character("B"), shift = true)
        assertEquals("AB", h.letters)
        assertEquals(GridSelection(0, isAcross = true), h.selection)
        h.key(HardwareKey.Return)
        assertEquals(listOf(Triple(0, "AB", false)), h.places, "one value, in ink")
    }

    @Test
    fun `the period flips pencil for the entry, which writes in it, R11`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("ab")
        assertTrue(h.key(HardwareKey.Character(".")))
        assertTrue(h.mode.pencil)
        assertEquals("AB", h.letters, "the entry stays open")
        h.key(HardwareKey.Return)
        assertEquals(listOf(Triple(0, "AB", true)), h.places)
    }

    @Test
    fun `done and return write the entry and step on as a typed letter would, R12`() {
        for (finish in listOf<(Harness) -> Unit>(
            { it.perform(HardwareKeyAction.Deck(DeckKey.Rebus)) },
            { it.key(HardwareKey.Return) },
        )) {
            val h = Harness(puzzle)
            h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
            h.type("he")
            finish(h)
            assertEquals(null, h.mode.rebus)
            assertEquals(listOf(Triple(0, "HE", false)), h.places)
            val typed = Harness(puzzle).also { it.type("h") }
            assertEquals(typed.selection, h.selection, "the advance a typed letter takes")
        }
    }

    @Test
    fun `escape cancels an open entry, sending nothing, the cursor in place, R12`() {
        for (pencil in listOf(false, true)) {
            val h = Harness(puzzle)
            h.selection = GridSelection(3, isAcross = true)
            h.mode = KeyMode(pencil = pencil)
            h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
            h.type("he")
            assertTrue(h.key(HardwareKey.Escape), "Escape is the entry's")
            assertEquals(null, h.mode.rebus)
            assertTrue(h.places.isEmpty() && h.clears.isEmpty(), "pencil $pencil")
            assertEquals(GridSelection(3, isAcross = true), h.selection)
        }
    }

    @Test
    fun `escape over a filled square leaves it holding what it held, R12`() {
        val h = Harness(puzzle)
        h.values[0] = "HEART"
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("sp")
        assertEquals("SP", h.letters)
        h.key(HardwareKey.Escape)
        assertEquals(null, h.mode.rebus)
        assertTrue(h.places.isEmpty() && h.clears.isEmpty())
        assertEquals("HEART", h.values[0])
        assertEquals(GridSelection(0, isAcross = true), h.selection)
    }

    @Test
    fun `an arrow writes the entry, then moves, with no typing advance, R13`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("he")
        h.key(HardwareKey.Down)
        assertEquals(listOf(Triple(0, "HE", false)), h.places)
        assertEquals(GridSelection(0, isAcross = false), h.selection, "across the axis: a toggle in place")
        assertEquals(null, h.mode.rebus)
    }

    @Test
    fun `tab writes the entry, then moves by word against the board as written, R13`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("he")
        h.key(HardwareKey.Tab)
        assertEquals(listOf(Triple(0, "HE", false)), h.places)
        val target = BoardNavigation.tabTarget(puzzle, true, 0, true, setOf(0), BoardNavigation.NavigationPrefs.DEFAULT)
        assertEquals(GridSelection(target.cell, target.isAcross), h.selection)
    }

    @Test
    fun `a clue step, a swipe or a jump writes the entry first, then moves, R13`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("he")
        h.apply(SolveKeys.move(h.env(), h.mode) { InputActions.nextWord(it) })
        assertEquals(listOf(Triple(0, "HE", false)), h.places)
        assertEquals(null, h.mode.rebus)
        assertNotEquals(0, h.selection.cell)
    }

    @Test
    fun `an unchanged entry writes nothing and the cursor stays, R14`() {
        val h = Harness(puzzle)
        h.values[0] = "HE"
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.key(HardwareKey.Return)
        assertTrue(h.places.isEmpty())
        assertEquals(GridSelection(0, isAcross = true), h.selection)
        assertEquals(null, h.mode.rebus)
    }

    @Test
    fun `an accidental start sends nothing and leaves the cursor, R16`() {
        for (out in listOf(HardwareKey.Escape, HardwareKey.Return)) {
            val h = Harness(puzzle)
            h.selection = GridSelection(3, isAcross = true)
            h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
            h.key(out)
            assertTrue(h.places.isEmpty() && h.clears.isEmpty(), "$out")
            assertEquals(GridSelection(3, isAcross = true), h.selection, "$out")
            assertEquals(null, h.mode.rebus)
        }
    }

    @Test
    fun `an emptied entry writes nothing when it leaves, R14`() {
        val h = Harness(puzzle)
        h.values[0] = "HE"
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.key(HardwareKey.Backspace)
        h.key(HardwareKey.Return)
        assertTrue(h.places.isEmpty() && h.clears.isEmpty())
        assertEquals("HE", h.values[0])
    }

    @Test
    fun `backspace on an empty entry closes it, writing nothing, cursor in place, R15`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("a")
        h.key(HardwareKey.Backspace)
        assertEquals("", h.letters)
        h.key(HardwareKey.Backspace)
        assertEquals(null, h.mode.rebus)
        assertTrue(h.places.isEmpty() && h.clears.isEmpty())
        assertEquals(GridSelection(0, isAcross = true), h.selection)
    }

    @Test
    fun `a room that ends under an entry closes it without writing, R17`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("he")
        h.frozen = true
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        assertEquals(null, h.mode.rebus)
        assertTrue(h.places.isEmpty())
        assertEquals(null, SolveKeys.close(h.mode).rebus)
    }

    @Test
    fun `a finished room opens no entry, R4`() {
        val h = Harness(puzzle)
        h.frozen = true
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        assertEquals(null, h.mode.rebus)
        assertEquals(null, SolveKeys.hold(h.env(), h.mode, 0) { null })
    }

    @Test
    fun `a tap on the composing square keeps its value to add to it, never turning the cursor, R18`() {
        val h = Harness(puzzle)
        h.values[0] = "HE"
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.apply(SolveKeys.tap(h.env(), h.mode, 0)!!)
        assertEquals(GridSelection(0, isAcross = true), h.selection)
        h.type("a")
        assertEquals("HEA", h.letters)
    }

    @Test
    fun `a tap on another square writes the entry, then moves there, R13`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("he")
        h.apply(SolveKeys.tap(h.env(), h.mode, 4)!!)
        assertEquals(listOf(Triple(0, "HE", false)), h.places)
        assertEquals(GridSelection(4, isAcross = true), h.selection)
        assertEquals(null, h.mode.rebus)
    }

    @Test
    fun `a hold opens an entry on its square, cursor moved, direction unchanged, R2`() {
        val h = Harness(puzzle)
        h.selection = GridSelection(0, isAcross = false)
        h.values[7] = "ON"
        h.apply(SolveKeys.hold(h.env(), h.mode, 7) { h.values[it] }!!)
        assertEquals(GridSelection(7, isAcross = false), h.selection)
        assertEquals(RebusEntry(7, "ON", "ON", true), h.mode.rebus)
        assertEquals(null, SolveKeys.hold(h.env(), KeyMode(), 6) { null }, "a block is not playable")
    }

    @Test
    fun `a hold on another square while composing writes the entry first, R2 R13`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.type("he")
        h.apply(SolveKeys.hold(h.env(), h.mode, 4) { h.values[it] }!!)
        assertEquals(listOf(Triple(0, "HE", false)), h.places)
        assertEquals(RebusEntry(4, "", "", false), h.mode.rebus)
    }

    @Test
    fun `a held delete stops at the word's start, even with the crossing pref on, 17_6`() {
        // A 1x7 strip, block at 3: words 0-2 and 4-6.
        val strip = BoardNavigation.Geometry(cols = 7, rows = 1, blocks = setOf(3))
        val h = Harness(strip, BoardNavigation.NavigationPrefs.DEFAULT.copy(backspaceIntoPreviousWord = true))
        h.fill(0, 1, 2, 4, 5)
        h.selection = GridSelection(6, isAcross = true)
        var steps = 0
        while (h.perform(HardwareKeyAction.HeldBackspace) && steps < 10) steps++
        assertEquals(listOf(5, 4), h.clears)
        assertEquals(GridSelection(4, isAcross = true), h.selection)
        assertEquals(setOf(0, 1, 2), h.filled, "the previous word is untouched")
    }

    @Test
    fun `a held delete edits the entry and stops at empty, never closing it, R15 17_6`() {
        val h = Harness(puzzle)
        h.perform(HardwareKeyAction.Deck(DeckKey.Rebus))
        h.key(HardwareKey.Character("a"))
        assertTrue(h.perform(HardwareKeyAction.HeldBackspace))
        assertEquals("", h.letters)
        assertFalse(h.perform(HardwareKeyAction.HeldBackspace), "empty: the repeat ends")
        assertEquals("", h.letters)
    }

    @Test
    fun `the room's surfaces are the room's to close`() {
        val h = Harness(puzzle)
        assertFalse(h.perform(HardwareKeyAction.CloseFan))
        assertFalse(h.perform(HardwareKeyAction.CloseClueList))
    }
}
