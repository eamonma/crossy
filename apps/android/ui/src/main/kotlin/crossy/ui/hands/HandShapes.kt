// The shapes of the hands on a board (packages/hand/HAND.md), each worked out once. A board is asked for all of its
// letters every time anything on it changes, and a letter's bytes never change.

package crossy.ui.hands

import android.util.LruCache
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Path
import crossy.hand.Hand
import crossy.hand.HandPart
import crossy.hand.HandRead
import crossy.hand.outline
import crossy.hand.read

internal class HandShapes(most: Int) {
    /** Null inside for a hand that does not read, which is not read again either. */
    private class Shape(val path: Path?)

    private var made = 0
    private val shapes = object : LruCache<String, Shape>(most) {
        override fun create(text: String): Shape {
            made += 1
            return Shape((Hand.read(text) as? HandRead.Read)?.hand?.path())
        }
    }

    /** How many have been worked out, and how many are kept. */
    val counts: Pair<Int, Int> get() = made to shapes.size()

    /** To fill, in a square of side 1. Null for a hand that does not read: the letter is printed. */
    fun path(text: String): Path? = shapes.get(text).path

    companion object {
        /** The thinnest a line is drawn, in squares: about a stem of the printed letter, and the same on every
         *  platform. A pen's lines are wider, so it is for the ones that would fade on a phone. */
        const val LEAST = 0.05

        /** The largest puzzle has 625 squares. */
        val shared = HandShapes(most = 1024)
    }
}

/** The parts to fill, as one path. */
internal fun Hand.path(): Path = Path().also { path ->
    for (part in outline(least = HandShapes.LEAST)) when (part) {
        is HandPart.Ribbon -> {
            part.places.forEachIndexed { i, (x, y) ->
                if (i == 0) path.moveTo(x.toFloat(), y.toFloat()) else path.lineTo(x.toFloat(), y.toFloat())
            }
            path.close()
        }
        // Round the way the ribbons go, since one that went the other way would be a hole in them.
        is HandPart.Round -> path.addOval(
            Rect(
                (part.at.x - part.radius).toFloat(), (part.at.y - part.radius).toFloat(),
                (part.at.x + part.radius).toFloat(), (part.at.y + part.radius).toFloat(),
            ),
            Path.Direction.Clockwise,
        )
    }
}
