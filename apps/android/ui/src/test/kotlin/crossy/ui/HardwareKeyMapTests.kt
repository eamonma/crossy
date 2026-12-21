// The hardware keyboard map (design/solve/ACCESSIBILITY.md A8), twin of apps/ios HardwareKeyMapTests:
// the web's keyboard map (apps/web/src/input/actions.ts keyEffect, root DESIGN.md section 5) as a pure
// key-to-action table. Where the web answers null (Enter, a Ctrl, Alt or Meta chord, a key outside
// A-Z0-9) the map answers null, so the system keeps the key. The room's own surfaces: Escape closes
// the rebus entry, the fan or the clue list, and the open rebus field keeps the keys.
package crossy.ui

import android.view.KeyEvent
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class HardwareKeyMapTests {
    private fun press(key: HardwareKey, shift: Boolean = false, ctrl: Boolean = false, alt: Boolean = false, meta: Boolean = false) =
        HardwareKeyPress(key, shift = shift, ctrl = ctrl, alt = alt, meta = meta)

    private fun action(key: HardwareKey, shift: Boolean = false, context: HardwareKeyContext = HardwareKeyContext()) =
        HardwareKeyMap.action(press(key, shift = shift), context)

    private fun ch(text: String) = HardwareKey.Character(text)

    // MARK: Letters and digits

    @Test
    fun `letters place through the deck path, lowercase folds ascii only, INV-1`() {
        assertEquals(HardwareKeyAction.Deck(DeckKey.Letter('A')), action(ch("a")))
        assertEquals(HardwareKeyAction.Deck(DeckKey.Letter('Z')), action(ch("z")))
    }

    @Test
    fun `digits place, the wire charset is A-Z0-9`() {
        assertEquals(HardwareKeyAction.Deck(DeckKey.Letter('0')), action(ch("0")))
        assertEquals(HardwareKeyAction.Deck(DeckKey.Letter('7')), action(ch("7")))
    }

    @Test
    fun `non-ascii and punctuation are not the board's, no locale casing rescue, INV-1`() {
        for (raw in listOf("é", "ß", "ı", "İ", "ǅ", "-", ",", "/", "?", "ab", "")) {
            assertNull(action(ch(raw)), "$raw must not reach the board")
        }
    }

    // MARK: Pencil (D33)

    @Test
    fun `period toggles pencil, D33`() {
        assertEquals(HardwareKeyAction.TogglePencil, action(ch(".")))
    }

    @Test
    fun `period flips pencil for an open rebus entry too, R11 D33`() {
        assertEquals(HardwareKeyAction.TogglePencil, action(ch("."), context = HardwareKeyContext(rebusOpen = true)))
    }

    @Test
    fun `a shifted letter inverts the mode for that letter, D33`() {
        assertEquals(HardwareKeyAction.InvertedLetter('Q'), action(ch("Q"), shift = true))
        assertEquals(HardwareKeyAction.InvertedLetter('Q'), action(ch("q"), shift = true))
    }

    @Test
    fun `a shifted letter in a rebus entry grows it like any letter, never pencil, R11 D33`() {
        assertEquals(HardwareKeyAction.Deck(DeckKey.Letter('Q')), action(ch("Q"), shift = true, context = HardwareKeyContext(rebusOpen = true)))
    }

    // MARK: Backspace, arrows, Tab, Space

    @Test
    fun `backspace and forward delete are aliased, like the web`() {
        assertEquals(HardwareKeyAction.Deck(DeckKey.Backspace), action(HardwareKey.Backspace))
        assertEquals(HardwareKeyAction.Deck(DeckKey.Backspace), action(HardwareKey.DeleteForward))
    }

    @Test
    fun `arrows carry their axis and heading, the model decides move or toggle`() {
        assertEquals(HardwareKeyAction.Arrow(isAcross = true, forward = false), action(HardwareKey.Left))
        assertEquals(HardwareKeyAction.Arrow(isAcross = true, forward = true), action(HardwareKey.Right))
        assertEquals(HardwareKeyAction.Arrow(isAcross = false, forward = false), action(HardwareKey.Up))
        assertEquals(HardwareKeyAction.Arrow(isAcross = false, forward = true), action(HardwareKey.Down))
    }

    @Test
    fun `tab moves by word, shift reverses`() {
        assertEquals(HardwareKeyAction.Word(forward = true), action(HardwareKey.Tab))
        assertEquals(HardwareKeyAction.Word(forward = false), action(HardwareKey.Tab, shift = true))
    }

    @Test
    fun `space is Space, by its key or its character`() {
        assertEquals(HardwareKeyAction.Space, action(HardwareKey.Space))
        assertEquals(HardwareKeyAction.Space, action(ch(" ")))
    }

    // MARK: Return and Escape

    @Test
    fun `return is not the board's outside the rebus field, like the web's Enter`() {
        assertNull(action(HardwareKey.Return))
    }

    @Test
    fun `escape closes the topmost surface first, then opens a rebus entry, R3`() {
        assertNull(action(HardwareKey.Escape), "no seat to compose from: the system keeps Escape")
        val seated = HardwareKeyContext(canRebus = true)
        assertEquals(HardwareKeyAction.Deck(DeckKey.Rebus), action(HardwareKey.Escape, context = seated), "nothing open: it opens one")
        assertEquals(HardwareKeyAction.CloseClueList, action(HardwareKey.Escape, context = seated.copy(clueListOpen = true)))
        assertEquals(HardwareKeyAction.CloseFan, action(HardwareKey.Escape, context = seated.copy(fanOpen = true, clueListOpen = true)))
    }

    @Test
    fun `insert opens a rebus entry for a seated player only, R3 R4`() {
        assertEquals(HardwareKeyAction.Deck(DeckKey.Rebus), action(HardwareKey.Insert, context = HardwareKeyContext(canRebus = true)))
        assertNull(action(HardwareKey.Insert), "a spectator or a finished room has no shortcut")
        assertEquals(HardwareKeyAction.Hold, action(HardwareKey.Insert, context = HardwareKeyContext(rebusOpen = true, canRebus = true)))
    }

    @Test
    fun `in an open entry return writes it and escape cancels it, R12`() {
        val rebus = HardwareKeyContext(rebusOpen = true, fanOpen = true, clueListOpen = true, canRebus = true)
        assertEquals(HardwareKeyAction.Deck(DeckKey.Rebus), action(HardwareKey.Return, context = rebus))
        assertEquals(HardwareKeyAction.CancelRebus, action(HardwareKey.Escape, context = rebus))
    }

    @Test
    fun `in an open entry letters grow it, space is held, and the moves move, R11 R13`() {
        val rebus = HardwareKeyContext(rebusOpen = true, canRebus = true)
        assertEquals(HardwareKeyAction.Deck(DeckKey.Letter('B')), action(ch("b"), context = rebus))
        assertEquals(HardwareKeyAction.Deck(DeckKey.Letter('4')), action(ch("4"), context = rebus))
        assertEquals(HardwareKeyAction.Deck(DeckKey.Backspace), action(HardwareKey.Backspace, context = rebus))
        assertEquals(HardwareKeyAction.Deck(DeckKey.Backspace), action(HardwareKey.DeleteForward, context = rebus))
        assertEquals(HardwareKeyAction.Hold, action(HardwareKey.Space, context = rebus))
        assertEquals(HardwareKeyAction.Hold, action(ch(" "), context = rebus))
        assertEquals(HardwareKeyAction.Arrow(isAcross = true, forward = true), action(HardwareKey.Right, context = rebus))
        assertEquals(HardwareKeyAction.Arrow(isAcross = false, forward = false), action(HardwareKey.Up, context = rebus))
        assertEquals(HardwareKeyAction.Word(forward = true), action(HardwareKey.Tab, context = rebus))
        assertEquals(HardwareKeyAction.Word(forward = false), action(HardwareKey.Tab, shift = true, context = rebus))
    }

    // MARK: System chords

    @Test
    fun `ctrl, alt and meta chords belong to the system, like the web's early return`() {
        val keys = listOf(ch("a"), ch("7"), HardwareKey.Backspace, HardwareKey.DeleteForward, HardwareKey.Left, HardwareKey.Tab, HardwareKey.Space, HardwareKey.Escape, HardwareKey.Return)
        for (key in keys) {
            assertNull(HardwareKeyMap.action(press(key, ctrl = true), HardwareKeyContext()))
            assertNull(HardwareKeyMap.action(press(key, alt = true), HardwareKeyContext()))
            assertNull(HardwareKeyMap.action(press(key, meta = true), HardwareKeyContext()))
        }
        assertNull(HardwareKeyMap.action(press(ch("v"), ctrl = true), HardwareKeyContext(rebusOpen = true)))
    }

    // MARK: From an Android key event to the map's key

    /** The room reads Android key events by key code for the non-text keys, whose characters vary by
     *  keyboard and layout; a text key carries the character the layout produced, Shift applied. */
    @Test
    fun `android key codes translate by code, text keys by their character`() {
        fun code(keyCode: Int, text: String = "", shift: Boolean = false, ctrl: Boolean = false) =
            HardwareKeyPress.fromKeyCode(keyCode, text, shift = shift, ctrl = ctrl, alt = false, meta = false)
        assertEquals(press(HardwareKey.Backspace), code(KeyEvent.KEYCODE_DEL))
        assertEquals(press(HardwareKey.DeleteForward), code(KeyEvent.KEYCODE_FORWARD_DEL))
        assertEquals(press(HardwareKey.Return), code(KeyEvent.KEYCODE_ENTER, "\n"))
        assertEquals(press(HardwareKey.Return), code(KeyEvent.KEYCODE_NUMPAD_ENTER, "\n"))
        assertEquals(press(HardwareKey.Escape), code(KeyEvent.KEYCODE_ESCAPE))
        assertEquals(press(HardwareKey.Insert), code(KeyEvent.KEYCODE_INSERT))
        assertEquals(press(HardwareKey.Tab, shift = true), code(KeyEvent.KEYCODE_TAB, "\t", shift = true))
        assertEquals(press(HardwareKey.Space), code(KeyEvent.KEYCODE_SPACE, " "))
        assertEquals(press(HardwareKey.Left), code(KeyEvent.KEYCODE_DPAD_LEFT))
        assertEquals(press(HardwareKey.Right), code(KeyEvent.KEYCODE_DPAD_RIGHT))
        assertEquals(press(HardwareKey.Up), code(KeyEvent.KEYCODE_DPAD_UP))
        assertEquals(press(HardwareKey.Down), code(KeyEvent.KEYCODE_DPAD_DOWN))
        assertEquals(press(ch("r")), code(KeyEvent.KEYCODE_R, "r"))
        assertEquals(press(ch("R"), shift = true), code(KeyEvent.KEYCODE_R, "R", shift = true))
        assertEquals(press(ch("r"), ctrl = true), code(KeyEvent.KEYCODE_R, "r", ctrl = true))
        assertEquals(press(ch(".")), code(KeyEvent.KEYCODE_PERIOD, "."))
    }

    // MARK: Held keys

    @Test
    fun `a held delete is the deck's held step, a held arrow is the arrow, 17_6`() {
        fun held(key: HardwareKey) = HardwareKeyMap.action(press(key), HardwareKeyContext(), held = true)
        assertEquals(HardwareKeyAction.HeldBackspace, held(HardwareKey.Backspace))
        assertEquals(HardwareKeyAction.HeldBackspace, held(HardwareKey.DeleteForward))
        assertEquals(HardwareKeyAction.Arrow(isAcross = true, forward = false), held(HardwareKey.Left))
        assertEquals(HardwareKeyAction.Arrow(isAcross = false, forward = true), held(HardwareKey.Down))
    }

    @Test
    fun `delete and the arrows repeat when held, letters and surfaces do not`() {
        for (key in listOf(HardwareKey.Backspace, HardwareKey.DeleteForward, HardwareKey.Left, HardwareKey.Right, HardwareKey.Up, HardwareKey.Down)) {
            assertTrue(key.repeatsWhenHeld, "$key")
        }
        for (key in listOf(ch("a"), HardwareKey.Tab, HardwareKey.Space, HardwareKey.Escape, HardwareKey.Insert, HardwareKey.Return)) {
            assertFalse(key.repeatsWhenHeld, "$key")
        }
    }
}
