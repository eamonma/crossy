// The colour a friend's hand is drawn in (DESIGN.md D54): theirs with a little ink in it, and more only where the square
// under it asks for more, so that a pale one is not lost on a tint or a check. The twin of iOS HandPaint.

package crossy.ui.hands

import crossy.design.RGBColor
import crossy.ui.BoardMarkStyle
import crossy.ui.CellFill
import crossy.ui.GridGround

internal object HandPaint {
    /** A letter this large may be a little fainter than small type (WCAG 1.4.3). */
    const val FLOOR = 3.0

    /** How much ink there is in a friend's colour: enough that the palest reads on a bare square. The website's own. */
    const val INK = 0.15

    fun color(color: RGBColor, paper: RGBColor, ink: RGBColor): RGBColor {
        var amount = INK
        while (amount < 1) {
            val drawn = color.mixed(ink, amount)
            if (drawn.contrast(paper) >= FLOOR) return drawn
            amount += 0.05
        }
        return ink
    }
}

/** The colours of one board's hands, each worked out once for the squares it stands on. */
internal class HandInks(private val ground: GridGround, private val style: BoardMarkStyle, private val tint: RGBColor) {
    private val known = HashMap<Pair<RGBColor, RGBColor>, RGBColor>()

    fun on(paper: RGBColor, color: RGBColor): RGBColor =
        known.getOrPut(color to paper) { HandPaint.color(color, paper, ground.tokens.ink) }

    /** What is under a letter: the square, and the one coat it wears. [friend] is the colour of whoever stands there,
     *  and [linked] how strong a linked clue's coat is now. */
    fun paper(fill: CellFill, friend: RGBColor?, linked: Float): RGBColor {
        val cell = ground.board.cell
        return when (fill) {
            CellFill.BLOCK -> ground.board.block
            CellFill.CHECK -> ground.board.check
            CellFill.CURRENT -> cell.mixed(tint, style.cursorAlpha.toDouble())
            CellFill.CROSS_REFERENCE -> cell.mixed(tint, linked.toDouble())
            CellFill.ACTIVE_WORD -> cell.mixed(tint, style.wordAlpha.toDouble())
            CellFill.TEAMMATE -> friend?.let { cell.mixed(it, style.teammateAlpha.toDouble()) } ?: cell
            CellFill.BASE -> cell
        }
    }
}
