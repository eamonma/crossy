// What is written on a square, as outlines. On a board with a picture a number and a pencilled letter, fainter than ink
// by design, stand on a rim of the square's own colour, so that they have the contrast they have on a plain square
// (PictureVeil), and the rim is the outline of the type itself, stroked. A friend's hand, which is in their colour, stands
// on one too, and its outline is the hand's. An ending is written with them too, so that a
// frame of it sets no type. The one place where what a square holds becomes a shape.

package crossy.ui.pictures

import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.hands.BoardHand
import crossy.ui.hands.outline
import crossy.ui.setFace

internal object WrittenOutlines {
    /** How wide each rim is stroked, in module units, half of it outside the type (the website's own). */
    const val LETTER_RIM = 4f
    const val NUMBER_RIM = 2.5f

    /** What a square holds, set as the board sets it, about the square's corner: in the [hand] it was written in (D54),
     *  or in print. [weight] is CSS's. */
    fun letter(value: String, weight: Int, hand: BoardHand? = null): Path =
        hand?.outline(GridModule.UNIT) ?: letter(value, Typeface.create(Typeface.DEFAULT, weight, false))

    /** In print, in another [face]. */
    fun letter(value: String, face: Typeface): Path {
        val paint = type().apply {
            typeface = face
            textAlign = Paint.Align.CENTER
        }
        val all = Path()
        setFace(value, GridModule.UNIT, paint) { line, x, baseline ->
            all.addPath(Path().also { paint.getTextPath(line, 0, line.length, x, baseline, it) })
        }
        return all
    }

    /** Every number of a board, where it stands but for its height: each has its foot on the top of its square. */
    fun numbers(geometry: GridGeometry): Path {
        val paint = type().apply { textSize = GridModule.NUMBER_FONT_SIZE }
        val all = Path()
        for ((cell, number) in geometry.numbers) {
            if (cell in geometry.blocks) continue
            val text = number.toString()
            val square = squareAt(cell % geometry.cols, cell / geometry.cols)
            all.addPath(Path().also { paint.getTextPath(text, 0, text.length, square.left + GridModule.NUMBER_LEADING, square.top, it) })
        }
        return all
    }

    /** For type that becomes a shape: a module unit is no point of the screen, so nothing is rounded to one. */
    fun type(): Paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.LINEAR_TEXT_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
}

/** The outlines of a board's letters, row by row. Only a row whose letters change is found again, so a letter costs its
 *  own row, and a pan or a pinch costs nothing. */
internal class LetterRims(private val geometry: GridGeometry) {
    private data class Written(val cell: Int, val value: String, val weight: Int, val hand: BoardHand?)
    private class Row(val letters: List<Written>, val path: Path)

    private var rows = List(geometry.rows) { Row(emptyList(), Path()) }
    private val outlines = HashMap<Pair<String, Int>, Path>()

    /** Each letter where it stands on a bare square. A square with anything else on it covers its own (the grid's
     *  draw), so where the cursor is changes nothing here. [faintAlone] leaves out the letters in ink: a guess is
     *  fainter, and so is a hand in a friend's colour. */
    fun paths(values: Map<Int, String>, pencil: Set<Int>, hands: Map<Int, BoardHand>, ground: GridGround, faintAlone: Boolean): List<Path> {
        fun isFaint(cell: Int) = cell in pencil || hands[cell]?.color != null
        val written = values.filter { (cell, value) -> value.isNotEmpty() && cell !in geometry.blocks && (!faintAlone || isFaint(cell)) }
            .map { (cell, value) -> Written(cell, value, if (cell in pencil) ground.pencilGlyphWeight else ground.glyphWeight, hands[cell]) }
            .groupBy { it.cell / geometry.cols }
        rows = rows.mapIndexed { i, row ->
            val letters = written[i].orEmpty().sortedBy { it.cell }
            if (letters == row.letters) row else Row(letters, path(letters))
        }
        return rows.map { it.path }
    }

    private fun path(letters: List<Written>) = Path().apply {
        for ((cell, value, weight, hand) in letters) {
            val square = squareAt(cell % geometry.cols, cell / geometry.cols)
            // Every hand is its own, where a printed letter comes again.
            val outline = if (hand != null) WrittenOutlines.letter(value, weight, hand) else outlines.getOrPut(value to weight) { WrittenOutlines.letter(value, weight) }
            addPath(outline, square.left, square.top)
        }
    }
}
