// What a show is drawn with: one paint that fills and one that draws along, and the colors a show says.

package crossy.ui.show

import android.graphics.Color
import android.graphics.Paint
import crossy.ui.pictures.alpha

internal class ShowPen {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }

    fun filling(color: Int, alpha: Double = 1.0): Paint = fill.apply { set(color, alpha) }

    /** [isRound]: its ends and its corners are. */
    fun drawing(color: Int, width: Float, alpha: Double = 1.0, isRound: Boolean = false): Paint = line.apply {
        set(color, alpha)
        strokeWidth = width
        strokeCap = if (isRound) Paint.Cap.ROUND else Paint.Cap.BUTT
        strokeJoin = if (isRound) Paint.Join.ROUND else Paint.Join.MITER
    }

    private fun Paint.set(color: Int, alpha: Double) {
        this.color = color
        this.alpha = alpha(alpha)
    }

    companion object {
        /** `#rrggbb`, the one way a show says a color. */
        fun color(said: String): Int = Color.parseColor(said)
    }
}
