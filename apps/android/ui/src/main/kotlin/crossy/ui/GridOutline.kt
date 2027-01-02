// Outline geometry for the board's rims (owner direction 2026-12-05: cursors told apart by shape, and
// more contrast on the dark board): your cursor, your word, a friend's cursor and word. A word is one object, so it gets one
// rect round the whole run, never per-cell borders that double up where squares meet. Module units
// throughout (GridModule); the camera scales them like everything else in the draw pass. Twin of the
// iOS GridOutline.

package crossy.ui

object GridOutline {
    /**
     * The stroke rect round a straight run of cells (a word, or a single square), for a stroke
     * [lineWidth] wide. The stroke lands wholly inside the run, so it never bleeds onto a neighbor; on
     * a side that meets the board's edge it also steps inside the closing frame. [inset] nests one ring
     * inside another (a friend on your cursor square). Null for no cells, or when the ring is too thick
     * for its run.
     */
    fun rect(cells: Set<Int>, rows: Int, cols: Int, lineWidth: Float, inset: Float = 0f): ModuleRect? {
        if (cols <= 0 || cells.isEmpty()) return null
        var minRow = Int.MAX_VALUE
        var maxRow = Int.MIN_VALUE
        var minCol = Int.MAX_VALUE
        var maxCol = Int.MIN_VALUE
        for (cell in cells) {
            minRow = minOf(minRow, cell / cols)
            maxRow = maxOf(maxRow, cell / cols)
            minCol = minOf(minCol, cell % cols)
            maxCol = maxOf(maxCol, cell % cols)
        }
        val unit = GridModule.UNIT
        val base = lineWidth / 2f + inset
        fun edge(onBoardEdge: Boolean) = base + if (onBoardEdge) GridModule.FRAME_STROKE else 0f
        val left = minCol * unit + edge(minCol == 0)
        val top = minRow * unit + edge(minRow == 0)
        val right = (maxCol + 1) * unit - edge(maxCol == cols - 1)
        val bottom = (maxRow + 1) * unit - edge(maxRow == rows - 1)
        if (right <= left || bottom <= top) return null
        return ModuleRect(left, top, right, bottom)
    }
}
