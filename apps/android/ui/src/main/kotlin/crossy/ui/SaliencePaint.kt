// What a linked entry looks like while the board makes room for it (design/solve/SALIENCE.md Y7, Y11),
// as plain values the grid reads: one flat ground in the viewer's own colour, deep enough to outweigh
// any friend's square that has stepped back, and pencil deepened only as far as its letters need.
// SaliencePaintTests holds the floors on every ground, for every roster colour.

package crossy.ui

import crossy.design.RGBColor

object SaliencePaint {
    /** A linked square's coat of the viewer's colour with the board [level] of the way back. */
    fun linkedAlpha(style: BoardMarkStyle, level: Float): Float =
        style.crossReferenceAlpha * (1f - level) + style.linkedAlpha * level

    /** A pencil letter's colour on a linked square that has come forward: the board's graphite, taken
     *  toward ink in 1% steps until it clears the floor (Y11.4). */
    fun linkedPencil(ground: GridGround, tint: RGBColor, style: BoardMarkStyle): RGBColor {
        val square = ground.board.cell.mixed(tint, style.linkedAlpha.toDouble())
        for (step in 0..100) {
            val pencil = ground.graphite.mixed(ground.tokens.ink, step / 100.0)
            if (pencil.contrast(square) >= FLOOR) return pencil
        }
        return ground.tokens.ink
    }

    /** 4.5:1, and a hair more for the rounding of the blended square. */
    private const val FLOOR: Double = 4.52
}
