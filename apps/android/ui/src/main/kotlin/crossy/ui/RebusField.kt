// The rebus entry (design/solve/REBUS.md): several letters composed for one square, as pure state the
// room holds while it is open. Twin of apps/web/src/input/rebus.ts. It opens holding what the square
// holds, selected, so the first letter replaces it and Backspace clears it, as any text field does
// (R5). Letters grow it to the wire's cap of 10 (PROTOCOL.md section 3; R9). Every way out but emptying
// it writes what it shows; an entry that ends where it began writes nothing, so opening one by accident
// costs nothing (R14, R16). The keys reach it through SolveKeys; nothing here touches a store.

package crossy.ui

import crossy.ui.copy.Copy

/** An open entry: the square it composes for, what that square held when it opened (empty for an
 *  empty square), what it shows (ASCII A-Z0-9, uppercase), and whether the opening value is selected,
 *  so the next letter replaces it and Backspace clears it. */
data class RebusEntry(val cell: Int, val seed: String, val letters: String, val selected: Boolean)

/** A typed character's outcome: the entry it leaves, or the cap's refusal (R9), which the room shows
 *  and says. */
sealed interface RebusLetter {
    data class Grown(val entry: RebusEntry) : RebusLetter
    data object Full : RebusLetter
}

object RebusField {
    /** The wire's value cap (PROTOCOL.md section 3): 1 to 10 characters. */
    const val CAP = 10

    /** Open an entry on [cell] holding [value], the square's rendered value or null (R5). */
    fun open(cell: Int, value: String?): RebusEntry {
        val seed = value.orEmpty()
        return RebusEntry(cell, seed, seed, selected = seed.isNotEmpty())
    }

    /** A typed character. Outside A-Z0-9 (after the ASCII fold, INV-1) it is held and the entry comes
     *  back unchanged. At the cap it is refused (R9). */
    fun letter(entry: RebusEntry, character: Char): RebusLetter {
        val glyph = InputActions.deckValue(character.toString()) ?: return RebusLetter.Grown(entry)
        if (entry.selected) return RebusLetter.Grown(entry.copy(letters = glyph, selected = false))
        if (entry.letters.length >= CAP) return RebusLetter.Full
        return RebusLetter.Grown(entry.copy(letters = entry.letters + glyph))
    }

    /** Backspace: clears a selected value, trims one letter, or on an empty entry closes it (null;
     *  R15). */
    fun backspace(entry: RebusEntry): RebusEntry? = when {
        entry.selected -> entry.copy(letters = "", selected = false)
        entry.letters.isEmpty() -> null
        else -> entry.copy(letters = entry.letters.dropLast(1))
    }

    /** A tap on the entry or its square: keep the opening value and add to it (R18). */
    fun keep(entry: RebusEntry): RebusEntry = if (entry.selected) entry.copy(selected = false) else entry

    /** What leaving the entry writes: its letters as one value, or nothing when it is empty or
     *  unchanged (R14). */
    fun write(entry: RebusEntry): GridMutation.Place? =
        if (entry.letters.isEmpty() || entry.letters == entry.seed) null else GridMutation.Place(entry.cell, entry.letters)
}

/** The entry's spoken value (R26): empty, or the letters it holds. */
internal fun rebusFieldSpeech(letters: String): String =
    if (letters.isEmpty()) Copy.solve.rebus.speech.empty else Copy.solve.rebus.speech.value(letters = letters)

/** Whether this device still owes the person the first-time line (R25): it shows each time an entry
 *  opens until they have written a rebus square here once. Persisted by the composition root beside the
 *  other device settings; previews, tests and the demo room keep it in memory. */
interface RebusHintMemory {
    /** True once a rebus square has been written on this device. */
    val written: Boolean
    fun markWritten()

    /** Remembers for as long as it lives. */
    class InMemory : RebusHintMemory {
        override var written: Boolean = false
            private set

        override fun markWritten() {
            written = true
        }
    }
}
