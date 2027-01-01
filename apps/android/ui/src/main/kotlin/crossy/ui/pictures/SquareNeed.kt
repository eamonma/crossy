// How much of a drawing each open square holds back, so that its letter can be read (PROTOCOL.md section 12, "Letters
// win"). A picture gets one veil for the whole grid, since a photograph in patches looks broken. A drawing is flat
// colours with edges, and most of it is fine as it is: so each square is measured by itself, on a small copy of the
// board, and only the ones that need it hold anything back. The twin of apps/web/src/art/drawn/hold.ts.

package crossy.ui.pictures

import crossy.boards.BoardMoment
import crossy.design.RGBColor
import crossy.ui.GridGround
import kotlin.math.cbrt
import kotlin.math.hypot
import kotlin.math.pow

/** What a square needs for one colour under its letter, 0 to 1. Near colours are one, so that each is worked out once. */
internal class SquareNeed(private val what: What, ground: GridGround) {
    enum class What {
        /** As much as the letter needs to be read. */
        LETTER,

        /** And until what shows is a tint: a coloured square is somebody while people solve ([QUIET]). */
        SOLVING,
    }

    private val square = ground.board.cell
    private val letter = ground.tokens.ink
    private val known = FloatArray(1 shl 3 * KEPT_BITS) { UNKNOWN }

    /** [color] is `0xRRGGBB`. */
    fun of(color: Int): Float {
        fun part(shift: Int) = color shr shift + 8 - KEPT_BITS and (1 shl KEPT_BITS) - 1
        val key = (part(16) shl 2 * KEPT_BITS) or (part(8) shl KEPT_BITS) or part(0)
        if (known[key] == UNKNOWN) known[key] = of(RGBColor(color)).toFloat()
        return known[key]
    }

    fun of(color: RGBColor): Double {
        val reads = least(0.0) { color.mixed(square, it).contrast(letter) >= PictureVeil.LETTER_FLOOR }
        return if (what == What.LETTER) reads else least(reads) { apart(color.mixed(square, it), square) <= QUIET }
    }

    /** The least from [low] on that does, closely enough. */
    private inline fun least(low: Double, does: (Double) -> Boolean): Double {
        if (does(low)) return low
        var (no, yes) = low to 1.0
        repeat(HALVINGS) {
            val middle = (no + yes) / 2
            if (does(middle)) yes = middle else no = middle
        }
        return yes
    }

    companion object {
        /** The farthest a colour on an open square may be from the plain square while people solve, in OKLab, where two
         *  pairs of colours as far apart look as different. The black squares say nothing and are the maker's, as
         *  strong as they like, and after the last letter so is the whole board. */
        const val QUIET = 0.04
        private const val KEPT_BITS = 6
        private const val UNKNOWN = -1f
        private const val HALVINGS = 7

        fun apart(a: RGBColor, b: RGBColor): Double {
            val (one, other) = lab(a) to lab(b)
            return hypot(hypot(one[0] - other[0], one[1] - other[1]), one[2] - other[2])
        }

        private fun lab(color: RGBColor): DoubleArray {
            fun linear(s: Double) = if (s <= 0.04045) s / 12.92 else ((s + 0.055) / 1.055).pow(2.4)
            val (r, g, b) = listOf(linear(color.unitRed), linear(color.unitGreen), linear(color.unitBlue))
            val l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
            val m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
            val s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
            return doubleArrayOf(
                0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
                1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
                0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
            )
        }
    }
}

/** The open squares of a board as they are at a moment, from a small copy of it. Used from one thread at a time. */
internal class SquareMeasure(painter: DressedPainter, private val ground: GridGround, private val points: Int) {
    private val painter = DressedPainter(painter.squares, painter.things.filter { it.comesUnder })
    private val squares = painter.squares
    private val copy by lazy { SquareCanvas(squares.bounds, points) }
    private val pixels by lazy { IntArray(copy.bitmap.width * copy.bitmap.height) }

    /** Calls [square] with the colours of each open square in turn, `0xRRGGBB` and the same array every time, or not at
     *  all where nothing is on the grid. The points at a square's edge are left out: they hold its line. */
    fun squares(moment: BoardMoment, square: (cell: Int, colors: IntArray) -> Unit) {
        val there = painter.things.map { it.id }
        if (moment.things.none { it.id in there && it.frame.isOn(squares.grid) }) return
        painter.bare(copy.canvas, moment, ground)
        val width = copy.bitmap.width
        copy.bitmap.getPixels(pixels, 0, width, 0, 0, width, copy.bitmap.height)
        val (cols, blocks) = squares.geometry.cols to squares.geometry.blocks
        val inner = points - 2
        val colors = IntArray(inner * inner)
        for (cell in 0 until squares.geometry.cellCount) {
            if (cell in blocks) continue
            val first = (cell / cols * points + 1) * width + cell % cols * points + 1
            for (i in colors.indices) colors[i] = pixels[first + i / inner * width + i % inner] and 0xFFFFFF
            square(cell, colors)
        }
    }
}

/** What each square of a drawn board holds back at a moment. */
internal class BoardNeeds(painter: DressedPainter, ground: GridGround, what: SquareNeed.What) {
    private val cells = painter.squares.geometry.cellCount
    private val measure = SquareMeasure(painter, ground, POINTS)
    private val need = SquareNeed(what, ground)

    fun at(moment: BoardMoment): FloatArray = FloatArray(cells).also { needs ->
        measure.squares(moment) { cell, colors ->
            // One point of a square may be worse than what it holds back for: a speck hides nothing.
            var most = 0f
            var next = 0f
            for (color in colors) {
                val much = need.of(color)
                if (much > most) {
                    next = most
                    most = much
                } else if (much > next) next = much
            }
            needs[cell] = next
        }
    }

    private companion object {
        /** Points measured across a square. */
        const val POINTS = 8
    }
}
