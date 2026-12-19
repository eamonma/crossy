// The inline rebus entry (EXPERIENCE.md baseline rebus: multi-glyph entry committed as one value).
// Two pieces, both twins of iOS. `RebusBuffer` is the pure buffer lifecycle iOS keeps in
// SelectionModel.pressInRebusMode: letters grow the buffer to the PROTOCOL.md §3 cap, backspace
// edits it and exits when it is already empty, and the rebus key commits the whole value (an empty
// commit just closes). It is pure over the buffer string so the room screen owns no rule, and the
// tests pin the cadence without a composable. The entry itself composes in the clue slot's frame
// (ClueBar.kt RebusSlotContent, iOS RebusSlotContent).

package crossy.ui

import crossy.ui.copy.Copy

/** One mode-changing step of the rebus buffer lifecycle (backspace and commit). `Editing` stays in
 *  rebus mode with the new buffer; `Exit` leaves rebus mode with nothing committed; `Commit` leaves
 *  and sends the value as one command (through InputActions.rebus). Twin of iOS's pressInRebusMode
 *  branches. Appending a letter never changes the mode, so `append` returns the buffer directly. */
sealed interface RebusStep {
    data class Editing(val buffer: String) : RebusStep
    data object Exit : RebusStep
    data class Commit(val value: String) : RebusStep
}

/** The rebus buffer transitions as pure functions (iOS SelectionModel.pressInRebusMode). The room
 *  screen holds the buffer string and routes deck keys here; nothing here touches a store. */
object RebusBuffer {
    /** The wire value charset cap (PROTOCOL.md §3): 1 to 10 glyphs. Twin of iOS's rebusGlyphCap. */
    const val GLYPH_CAP = 10

    /** A letter into the buffer: append its normalized glyph while under the cap, else hold. A
     *  non-value character (nothing the deck offers) is ignored, exactly as iOS's guard drops it.
     *  Always stays in rebus mode, so this returns the next buffer string. */
    fun append(buffer: String, character: Char): String {
        if (buffer.length >= GLYPH_CAP) return buffer
        val glyph = InputActions.deckValue(character.toString()) ?: return buffer
        return buffer + glyph
    }

    /** Backspace edits the buffer; on an already-empty buffer it leaves rebus mode (iOS: backspace
     *  on an empty buffer exits). Rebus editing never clears board cells. */
    fun backspace(buffer: String): RebusStep =
        if (buffer.isEmpty()) RebusStep.Exit else RebusStep.Editing(buffer.dropLast(1))

    /** The rebus key commits: a non-empty buffer sends its value, an empty one just closes (iOS:
     *  an empty commit just closes). */
    fun commit(buffer: String): RebusStep =
        if (buffer.isEmpty()) RebusStep.Exit else RebusStep.Commit(buffer)
}

/** The rebus field's spoken line, one whole message: empty, or the letters typed so far. */
internal fun rebusFieldSpeech(buffer: String): String =
    if (buffer.isEmpty()) Copy.solve.rebus.speech.empty else Copy.solve.rebus.speech.value(letters = buffer)
