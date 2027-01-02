// Which squares of a room show a handwritten letter, and how each is drawn (DESIGN.md D54), from the store's composite
// as the letters are (INV-10). A friend's is in their colour and your own is in the board's ink, as every printed letter
// is. A solved board is the room's and has each square's colour under its letter, so there they are all ink.

package crossy.ui.hands

import crossy.protocol.GameStatus
import crossy.store.RenderModel
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.Presence

/** A square that is not here is in print: a typed letter, or a hand that does not read. */
internal fun roomHands(render: RenderModel, geometry: GridGeometry, ground: GridGround): Map<Int, BoardHand> = buildMap {
    for (cell in 0 until geometry.cellCount) {
        val text = render.renderHand(cell) ?: continue
        val shape = HandShapes.shared.shape(text) ?: continue
        val friend = render.renderWriter(cell)?.takeIf { it != render.selfUserId && render.status != GameStatus.COMPLETED }
        put(cell, BoardHand(text, shape, friend?.let { Presence.colorOf(it, render.participants, ground) }))
    }
}
