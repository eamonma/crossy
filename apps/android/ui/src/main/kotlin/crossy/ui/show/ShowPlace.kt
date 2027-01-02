// Where a board stands on the canvas that it is drawn on, and what of it is measured in the screen's own points there.

package crossy.ui.show

import android.graphics.Canvas
import crossy.ui.GridModule
import crossy.ui.ending.EndingFrame
import crossy.ui.pictures.WrittenOutlines

/** [x] and [y] are the grid's corner, in the screen's points, and [px] is how many of them a module unit has. */
internal data class ShowPlace(val x: Float, val y: Float, val px: Float) {
    /** No line of the board is thinner than one point. */
    val hairline = maxOf(GridModule.HAIRLINE, 1 / px)
    val ring = maxOf(GridModule.CIRCLE_STROKE, 1 / px)

    /** How far under the top of its square a number has its foot, in module units. The board sets a number's line one
     *  point down, and a line begins at a whole point. */
    val numberFoot = (1 - WrittenOutlines.type().apply { textSize = GridModule.NUMBER_FONT_SIZE * px }.fontMetricsInt.ascent) / px

    companion object {
        /** [canvas] is in module units, down from the grid's corner, and all of it is seen in [frame]. */
        fun of(canvas: Canvas, frame: EndingFrame): ShowPlace {
            val px = canvas.width / frame.room.width()
            return ShowPlace(-frame.room.left * px, -frame.room.top * px, px)
        }
    }
}
