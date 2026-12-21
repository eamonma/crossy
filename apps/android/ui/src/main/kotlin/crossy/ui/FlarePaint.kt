// What a flare paints on the board (design/solve/FLARE.md F8) and how far the duck sinks a square
// (F9), as plain colour values the grid reads. Every letter keeps 4.5:1 against what it sits on, on
// every ground (FlarePaintTests): the wash is light enough for ink, the called square picks the ink or
// the paper for its letter and initial and deepens only as far as the floor needs, and a ducked square
// sinks toward the blocks no further than ink allows.

package crossy.ui

import crossy.design.RGBColor

/** A called square (F8): solid in its caller's colour, their initial in [solid]'s mark. */
data class FlareSquare(val solid: FlarePaint.Solid, val initial: String)

/** The flare as the board draws it: the called word washed in the newest caller's colour, each
 *  caller's square solid with their initial. The marks' strength comes in a [FlareFrame]. */
data class BoardFlare(
    val word: Set<Int>,
    val wash: RGBColor,
    val squares: Map<Int, FlareSquare>,
)

/** One frame of the flare's motion: the marks' strength (F10, F17) and the duck's depth (F9). Read
 *  inside draw and layer blocks only, so the motion redraws the board and never recomposes the room. */
data class FlareFrame(val opacity: Float = 0f, val depth: Float = 0f) {
    companion object {
        val REST = FlareFrame()
    }
}

object FlarePaint {
    /** The wash over the called word, in the caller's colour: louder than the viewer's own word
     *  (BoardMarkStyle.TINT.wordAlpha), quieter than their cursor square. */
    const val WASH_ALPHA: Float = 0.26f

    /** How far a square sinks toward the blocks at the duck's full depth, per ground. Dark paper is
     *  already near the blocks, so it travels further to read as a step. */
    const val DUCK_SINK_LIGHT: Double = 0.07
    const val DUCK_SINK_DARK: Double = 0.34

    /** The called square: solid in the caller's colour, its letter and initial in the board's ink or
     *  paper, whichever reads. */
    data class Solid(val fill: RGBColor, val mark: RGBColor)

    private const val FLOOR: Double = 4.5

    fun solid(colour: RGBColor, ground: GridGround): Solid {
        val ink = ground.tokens.ink
        val paper = ground.board.cell
        for (step in 0..100) {
            val amount = step / 100.0
            // Toward ink, the paper reads better on it; toward the paper, the ink does.
            val deeper = colour.mixed(ink, amount)
            val lighter = colour.mixed(paper, amount)
            val best = listOf(Solid(deeper, paper), Solid(lighter, ink), Solid(deeper, ink), Solid(lighter, paper))
                .maxBy { it.mark.contrast(it.fill) }
            if (best.mark.contrast(best.fill) >= FLOOR) return best
        }
        return Solid(colour.mixed(ink, 1.0), paper)
    }

    /** The line's ground (F11): the caller's colour laid lightly over the canvas, about as strong as the
     *  board's own word tint, so the line reads as theirs and the ink on it stays crisp. */
    fun lineWash(colour: RGBColor, ground: GridGround): RGBColor =
        ground.tokens.canvas.mixed(colour, if (ground.isDark) 0.22 else 0.14)

    /** The clue's text on the line: quieter than the names, and still 4.5:1 on any line wash. */
    fun lineQuiet(ground: GridGround): RGBColor =
        ground.tokens.number.mixed(ground.tokens.ink, if (ground.isDark) 0.4 else 0.5)

    /** A square's paper at the duck's [depth]: the plain square at rest, sunk toward the blocks at 1. */
    fun duckedSquare(ground: GridGround, depth: Float): RGBColor {
        if (depth <= 0f) return ground.board.cell
        val sink = if (ground.isDark) DUCK_SINK_DARK else DUCK_SINK_LIGHT
        return ground.board.cell.mixed(ground.board.block, sink * depth.coerceIn(0f, 1f))
    }
}
