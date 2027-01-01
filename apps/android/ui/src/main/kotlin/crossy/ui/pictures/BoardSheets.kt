// The board people solve on, where its maker had it dressed: the squares, what is on them and what each open square holds
// back, drawn once into pictures. So a letter, a pan or a pinch costs the board one picture to lay, however much is drawn
// on it. They are drawn again for another ground or puzzle.

package crossy.ui.pictures

import android.graphics.Bitmap
import android.graphics.RectF
import crossy.ui.GridGround
import crossy.ui.GridModule
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.sqrt

/** [frame] is where each lies, in module units. */
internal class BoardSheets private constructor(private val sheets: List<Sheet>, val frame: RectF) {
    /** [points] are its pixels to a square. */
    private class Sheet(val image: Bitmap, val points: Int)

    /** The one for a square that is this many pixels on the screen: the coarsest that is fine enough. */
    fun sheet(points: Float): Bitmap = (sheets.firstOrNull { it.points >= floor(points) } ?: sheets.last()).image

    /** With one for the closest zoom, where there is more to see in it. */
    fun sharper(board: DressedBoard, ground: GridGround, held: FloatArray, closest: Int): BoardSheets {
        val points = points(frame, closest, FINEST_PIXELS)
        return if (points <= sheets.last().points) this else BoardSheets(sheets + sheet(board, frame, points, ground, held), frame)
    }

    companion object {
        /** As many pixels to a square as the whole board has on a phone at rest. */
        private const val COARSE_POINTS = 96

        /** The most pixels each sheet has, for a large grid. */
        private const val COARSE_PIXELS = 3_000_000.0
        private const val FINEST_PIXELS = 8_000_000.0
        private const val FEWEST_POINTS = 8

        /** The coarse one alone, which is there as soon as the board is. */
        fun first(board: DressedBoard, ground: GridGround, held: FloatArray): BoardSheets {
            val frame = frame(board)
            return BoardSheets(listOf(sheet(board, frame, points(frame, COARSE_POINTS, COARSE_PIXELS), ground, held)), frame)
        }

        /** The grid, and as far as anything passes it, to whole squares: they are whole pixels at any size, so that a
         *  square's edge is a pixel's. */
        private fun frame(board: DressedBoard): RectF {
            fun whole(reach: Float) = ceil(reach / GridModule.UNIT) * GridModule.UNIT
            val (left, top, right, bottom) = board.reach
            return RectF(board.squares.bounds).apply {
                this.left -= whole(left)
                this.top -= whole(top)
                this.right += whole(right)
                this.bottom += whole(bottom)
            }
        }

        private fun sheet(board: DressedBoard, frame: RectF, points: Int, ground: GridGround, held: FloatArray) =
            Sheet(board.drawn(frame, points, ground, held).apply { setHasMipMap(true); prepareToDraw() }, points)

        private fun points(frame: RectF, most: Int, pixels: Double): Int {
            val squares = frame.width().toDouble() * frame.height() / (GridModule.UNIT * GridModule.UNIT)
            return sqrt(pixels / squares).toInt().coerceIn(FEWEST_POINTS, most)
        }
    }
}
