// What a show is drawn with: one paint that fills and one that draws along, and the colors a show says.

package crossy.ui.show

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import crossy.stage.StagePath
import kotlin.math.roundToInt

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
        this.alpha = (255 * alpha).roundToInt()
    }

    companion object {
        /** `#rrggbb`, the one way a show says a color. */
        fun color(said: String): Int = Color.parseColor(said)

        /** For letters that become outlines: a module unit is no point of the screen, so nothing is rounded to one. */
        fun type(): Paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.LINEAR_TEXT_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
    }
}

/** Draws, and then the canvas is as it was. */
internal inline fun Canvas.kept(draw: Canvas.() -> Unit) {
    save()
    draw()
    restore()
}

/** A prop's path, in its own units. */
internal fun outlineOf(words: List<StagePath.Word>): Path = Path().apply {
    for (word in words) {
        fun at(i: Int) = word.numbers[i].toFloat()
        when (word.letter) {
            'M' -> moveTo(at(0), at(1))
            'L' -> lineTo(at(0), at(1))
            'Q' -> quadTo(at(0), at(1), at(2), at(3))
            'C' -> cubicTo(at(0), at(1), at(2), at(3), at(4), at(5))
            'Z' -> close()
        }
    }
}
