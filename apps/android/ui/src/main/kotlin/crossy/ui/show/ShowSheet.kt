// Something that covers the board and is kept by the graphics chip as one picture, until there is something else on it or
// the board is somewhere else. A show dims two hundred squares for ten seconds, and has them drawn once.

package crossy.ui.show

import android.graphics.Canvas
import android.graphics.RectF
import android.graphics.RenderNode
import crossy.ui.pictures.saved
import kotlin.math.ceil
import kotlin.math.floor

/** [bounds] are what it covers, in module units down from the grid's corner. */
internal class ShowSheet(private val bounds: RectF) {
    private val node = RenderNode("show").apply { setUseCompositingLayer(true, null) }
    private var what: Any? = null
    private var place: ShowPlace? = null

    /** [what] is all that decides what [paint] draws. Both canvases are in module units, down from the grid's corner. */
    fun draw(canvas: Canvas, place: ShowPlace, what: Any, paint: (Canvas) -> Unit) {
        // A canvas with no chip behind it keeps nothing.
        if (!canvas.isHardwareAccelerated) return paint(canvas)
        // It lies on whole points, so that it is laid down as sharp as it was drawn.
        val left = floor(place.x + bounds.left * place.px)
        val top = floor(place.y + bounds.top * place.px)
        if (!node.hasDisplayList() || what != this.what || place != this.place) {
            node.setPosition(0, 0, ceil(bounds.width() * place.px).toInt() + 1, ceil(bounds.height() * place.px).toInt() + 1)
            val sheet = node.beginRecording()
            sheet.translate(place.x - left, place.y - top)
            sheet.scale(place.px, place.px)
            paint(sheet)
            node.endRecording()
            this.what = what
            this.place = place
        }
        canvas.saved {
            scale(1 / place.px, 1 / place.px)
            translate(left - place.x, top - place.y)
            drawRenderNode(node)
        }
    }
}
