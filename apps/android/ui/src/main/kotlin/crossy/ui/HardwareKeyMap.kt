// The hardware keyboard map (design/solve/ACCESSIBILITY.md A8), twin of apps/ios HardwareKeyMap.swift:
// a Bluetooth or USB keyboard (or a Chromebook's) solves on Android by the same keyboard map the web
// runs (apps/web/src/input/actions.ts keyEffect, root DESIGN.md section 5). The map is pure: a key press
// and the room's open surfaces in, one action out, so the JVM pins it and the navigation vectors run
// through it (HardwareKeyVectorTests). Every cursor rule stays in the engine: the actions land on
// SolveKeys, which goes through InputActions and BoardNavigation exactly as the deck does, with the
// person's navigation prefs.
//
// Where the web answers null (Enter, a Ctrl, Alt or Meta chord, a character outside A-Z0-9) the map
// answers null and the system keeps the key. The room's own surfaces: Escape closes the rebus entry,
// the fan or the clue list, topmost first, and an open rebus field keeps the keys.

package crossy.ui

import android.view.KeyEvent

/** One hardware key, platform-neutral so the JVM runs the map. */
sealed interface HardwareKey {
    /** A key that produces text: its characters with Shift applied. */
    data class Character(val text: String) : HardwareKey

    /** The key labelled Backspace (Delete on Apple keyboards). */
    data object Backspace : HardwareKey

    /** Forward delete. The web aliases Delete to Backspace; so does the map. */
    data object DeleteForward : HardwareKey
    data object Left : HardwareKey
    data object Right : HardwareKey
    data object Up : HardwareKey
    data object Down : HardwareKey
    data object Tab : HardwareKey
    data object Space : HardwareKey
    data object Escape : HardwareKey
    data object Return : HardwareKey

    /** Whether holding the key repeats it: Delete and the arrows. Android repeats every held key, so
     *  the room passes on the repeats of these and drops the rest, as iOS repeats only these. */
    val repeatsWhenHeld: Boolean
        get() = when (this) {
            Backspace, DeleteForward, Left, Right, Up, Down -> true
            is Character, Tab, Space, Escape, Return -> false
        }
}

/** A key and the modifiers that decide whether it is the board's. Meta is the Windows or Command
 *  key, Alt the Option key. */
data class HardwareKeyPress(
    val key: HardwareKey,
    val shift: Boolean,
    val ctrl: Boolean,
    val alt: Boolean,
    val meta: Boolean,
) {
    companion object {
        /** An Android key event as the map's: the non-text keys by key code (their characters vary by
         *  keyboard and layout), a text key by the character the layout produced, Shift applied. Caps
         *  Lock, Num Lock and Fn are not chords, so only Shift, Ctrl, Alt and Meta carry through. */
        fun fromKeyCode(keyCode: Int, text: String, shift: Boolean, ctrl: Boolean, alt: Boolean, meta: Boolean): HardwareKeyPress {
            val key = when (keyCode) {
                KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> HardwareKey.Return
                KeyEvent.KEYCODE_ESCAPE -> HardwareKey.Escape
                KeyEvent.KEYCODE_DEL -> HardwareKey.Backspace
                KeyEvent.KEYCODE_FORWARD_DEL -> HardwareKey.DeleteForward
                KeyEvent.KEYCODE_TAB -> HardwareKey.Tab
                KeyEvent.KEYCODE_SPACE -> HardwareKey.Space
                KeyEvent.KEYCODE_DPAD_LEFT -> HardwareKey.Left
                KeyEvent.KEYCODE_DPAD_RIGHT -> HardwareKey.Right
                KeyEvent.KEYCODE_DPAD_UP -> HardwareKey.Up
                KeyEvent.KEYCODE_DPAD_DOWN -> HardwareKey.Down
                else -> HardwareKey.Character(text)
            }
            return HardwareKeyPress(key, shift, ctrl, alt, meta)
        }
    }
}

/** The room's surfaces a key can act on, topmost first for Escape. */
data class HardwareKeyContext(
    val rebusOpen: Boolean = false,
    val fanOpen: Boolean = false,
    val clueListOpen: Boolean = false,
)

/** What a key does. The selection actions land on SolveKeys; closing the fan and the clue list is the
 *  room's. */
sealed interface HardwareKeyAction {
    /** Letters, digits, Backspace and the rebus commit: the deck's own path, so the rebus field and
     *  the frozen rule behave exactly as under a finger. */
    data class Deck(val key: DeckKey) : HardwareKeyAction

    /** A letter typed with Shift held: placed in the other pencil mode, the mode unchanged (D33). */
    data class InvertedLetter(val character: Char) : HardwareKeyAction

    /** `.`: toggle pencil mode (D33), the web's shortcut. */
    data object TogglePencil : HardwareKeyAction

    /** An arrow: along the current axis it moves one square, across it toggles in place. */
    data class Arrow(val isAcross: Boolean, val forward: Boolean) : HardwareKeyAction

    /** Tab and Shift-Tab: the next or previous word. */
    data class Word(val forward: Boolean) : HardwareKeyAction

    /** Space, by the person's pref: clear and advance, or switch direction. */
    data object Space : HardwareKeyAction

    /** One step of a held Delete: the deck's held Backspace (17.6), which never crosses into the
     *  previous word and reports when there is nothing left to do. */
    data object HeldBackspace : HardwareKeyAction
    data object CancelRebus : HardwareKeyAction
    data object CloseFan : HardwareKeyAction
    data object CloseClueList : HardwareKeyAction

    /** Consumed with no effect: the open rebus field keeps the keys that would move the cursor. */
    data object Hold : HardwareKeyAction
}

object HardwareKeyMap {
    /** The action for a key press in the room's current state, or null when the key is not the
     *  board's and the system should keep it. `held` is a repeat of a key still down: Delete then
     *  takes the deck's held step. */
    fun action(press: HardwareKeyPress, context: HardwareKeyContext, held: Boolean = false): HardwareKeyAction? {
        // The web's first line: a Ctrl, Alt or Meta chord is never the board's.
        if (press.ctrl || press.alt || press.meta) return null
        val composing = context.rebusOpen
        return when (val key = press.key) {
            HardwareKey.Space -> if (composing) HardwareKeyAction.Hold else HardwareKeyAction.Space
            is HardwareKey.Character -> when (key.text) {
                " " -> if (composing) HardwareKeyAction.Hold else HardwareKeyAction.Space
                // The pencil toggle (D33). An open rebus field keeps it.
                "." -> if (composing) null else HardwareKeyAction.TogglePencil
                else -> {
                    // One ASCII letter or digit, folded ASCII-only (INV-1) by the deck's own
                    // normalizer; anything else, accented letters included, is the system's.
                    if (key.text.length != 1 || key.text[0].code > 0x7F) return null
                    val glyph = InputActions.deckValue(key.text)?.firstOrNull() ?: return null
                    if (press.shift && !composing) HardwareKeyAction.InvertedLetter(glyph)
                    else HardwareKeyAction.Deck(DeckKey.Letter(glyph))
                }
            }
            HardwareKey.Backspace, HardwareKey.DeleteForward ->
                if (held) HardwareKeyAction.HeldBackspace else HardwareKeyAction.Deck(DeckKey.Backspace)
            HardwareKey.Left -> if (composing) HardwareKeyAction.Hold else HardwareKeyAction.Arrow(isAcross = true, forward = false)
            HardwareKey.Right -> if (composing) HardwareKeyAction.Hold else HardwareKeyAction.Arrow(isAcross = true, forward = true)
            HardwareKey.Up -> if (composing) HardwareKeyAction.Hold else HardwareKeyAction.Arrow(isAcross = false, forward = false)
            HardwareKey.Down -> if (composing) HardwareKeyAction.Hold else HardwareKeyAction.Arrow(isAcross = false, forward = true)
            HardwareKey.Tab -> if (composing) HardwareKeyAction.Hold else HardwareKeyAction.Word(forward = !press.shift)
            // The web leaves Enter alone; the open rebus field commits on it.
            HardwareKey.Return -> if (composing) HardwareKeyAction.Deck(DeckKey.Rebus) else null
            HardwareKey.Escape -> when {
                composing -> HardwareKeyAction.CancelRebus
                context.fanOpen -> HardwareKeyAction.CloseFan
                context.clueListOpen -> HardwareKeyAction.CloseClueList
                else -> null
            }
        }
    }
}
