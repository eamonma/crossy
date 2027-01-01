// How far what is drawn goes past the grid on each side, in module units.

package crossy.ui.pictures

import android.graphics.RectF
import crossy.boards.ArtFrame
import crossy.ui.GridModule

data class BoardReach(val left: Float = 0f, val top: Float = 0f, val right: Float = 0f, val bottom: Float = 0f) {
    /** More than a grid's own line, for which nothing makes room. */
    val passes: Boolean get() = maxOf(left, top, right, bottom) > GridModule.UNIT * 0.25f

    /** Room for both. */
    internal fun union(other: BoardReach) =
        BoardReach(maxOf(left, other.left), maxOf(top, other.top), maxOf(right, other.right), maxOf(bottom, other.bottom))

    companion object {
        val NONE = BoardReach()

        /** How far these go past a grid with these [bounds]. */
        internal fun of(frames: List<ArtFrame>, bounds: RectF): BoardReach {
            val all = RectF(bounds).apply { frames.forEach { union(it.rect) } }
            return BoardReach(bounds.left - all.left, bounds.top - all.top, all.right - bounds.right, all.bottom - bounds.bottom)
        }
    }
}
