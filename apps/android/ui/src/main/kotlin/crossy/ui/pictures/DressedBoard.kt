// A board that is dressed while people solve it, ready to be drawn on any ground (PROTOCOL.md section 12, "A picture on
// the board" and "A strip of boards"): a puzzle's layers with its pictures open.

package crossy.ui.pictures

import android.graphics.Bitmap
import android.graphics.RectF
import crossy.boards.ArtLayer
import crossy.boards.BoardMoment
import crossy.boards.ThingAt
import crossy.boards.Way
import crossy.ui.GridGround

/** [pictures] are by the place of their layer. One that did not come is not there. */
internal class DressedBoard(val squares: BoardSquares, layers: List<ArtLayer>, pictures: Map<Int, Bitmap>) {
    private val things: List<DressedThing>
    private val moment: BoardMoment

    init {
        val there = layers.mapIndexedNotNull { i, layer ->
            val (body, colors) = when (layer) {
                is ArtLayer.Picture -> DressedThing.Body.Picture(pictures[i] ?: return@mapIndexedNotNull null) to null
                is ArtLayer.Drawn -> DressedThing.Body.Drawn(ReadDrawing(layer.drawing)) to layer.colors
            }
            DressedThing("$i", body, layer.on) to
                ThingAt("$i", shown = 1.0, way = Way.ONCE, state = 0.0, strength = layer.strength ?: 1.0, colors = colors, frame = layer.frame)
        }
        things = there.map { it.first }
        moment = BoardMoment(k = 0, things = there.map { it.second }, dark = 0.0, gone = emptyList(), lit = emptyList())
    }

    val isEmpty: Boolean get() = things.isEmpty()

    /** How far all that is there goes past the grid. */
    val reach: BoardReach = BoardReach.of(moment.things.map { it.frame }, squares.bounds)

    /** Anything on it is a drawing, or keeps to some squares, so each square holds back by itself ([SquareNeed]). A
     *  maker's pictures alone, each laid as it is, have one veil ([PictureVeil]). */
    val isDrawn: Boolean = layers.any { it is ArtLayer.Drawn || it.on != null || it.strength != null }

    /** What each open square holds back on this ground. */
    fun held(ground: GridGround): FloatArray =
        if (isDrawn) BoardNeeds(painter(), ground, SquareNeed.What.SOLVING).at(moment) else {
            val much = veil(ground).toFloat()
            FloatArray(squares.geometry.cellCount) { if (it in squares.geometry.blocks) 0f else much }
        }

    /** The one veil that every open square needs, for the letters to be read over all of it. */
    fun veil(ground: GridGround): Double {
        val pixels = ArrayList<Int>()
        SquareMeasure(painter(), ground, VEIL_POINTS).squares(moment) { _, colors -> colors.forEach(pixels::add) }
        return PictureVeil.strength(PictureVeil.colors(pixels), ground.board.cell, ground.tokens.ink)
    }

    /** What is in [region] of it, in module units, [points] to a square. */
    fun drawn(region: RectF, points: Int, ground: GridGround, held: FloatArray): Bitmap =
        SquareCanvas(region, points).also { painter().under(it.canvas, moment, ground, held) }.bitmap

    private fun painter() = DressedPainter(squares, things)

    private companion object {
        /** Points measured across a square of a photograph, which has more in it than a drawing. */
        const val VEIL_POINTS = 12
    }
}
