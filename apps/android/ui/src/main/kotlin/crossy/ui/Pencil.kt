// Pencil in the room (PROTOCOL.md §4 to §8; DESIGN.md D33). Pencil mode is the room screen's local
// state, off every time a room opens and never persisted; each keystroke carries it to the store,
// which owns everything a write means (overlay, wire, echo, flash). The board paints the composite's
// pencil letters in graphite, and a solved board paints every letter as ink.

package crossy.ui

import crossy.protocol.GameStatus
import crossy.store.GameStore
import crossy.store.RenderModel

object PencilInput {
    /** Send one intent's mutations in the current mode. A letter in pencil mode writes pencil, in ink
     *  mode writes ink, so the same letter in the other mode inks a guess or downgrades a letter. A
     *  clear carries no mode: backspace clears in either. */
    fun write(store: GameStore, mutations: List<GridMutation>, pencil: Boolean) {
        for (mutation in mutations) when (mutation) {
            is GridMutation.Place -> store.placeLetter(mutation.cell, mutation.value, pencil = pencil)
            is GridMutation.Clear -> store.clearCell(mutation.cell)
        }
    }

    /** The squares the board paints in graphite: every composite letter that renders pencil, through
     *  the store's own overlay-over-sequenced rule. Empty on a solved board, which renders every letter
     *  as ink (PROTOCOL.md §10: a solved grid looks solved; the log keeps the record). */
    fun cells(render: RenderModel, geometry: GridGeometry): Set<Int> {
        if (render.status == GameStatus.COMPLETED) return emptySet()
        val out = HashSet<Int>()
        for (cell in 0 until geometry.cellCount) {
            if (cell !in geometry.blocks && render.renderPencil(cell)) out.add(cell)
        }
        return out
    }
}

/** The composite letters the board draws and navigation reads as filled (INV-10). A pencil letter
 *  is a letter, so it fills its square for typing advance, Tab and the backspace rules (D33). */
internal fun boardValues(render: RenderModel, geometry: GridGeometry): Map<Int, String> {
    val out = HashMap<Int, String>()
    for (cell in 0 until geometry.cellCount) {
        if (cell in geometry.blocks) continue
        render.renderValue(cell)?.let { out[cell] = it }
    }
    return out
}
