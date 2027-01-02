// Outline geometry for the board's rims (owner direction 2026-12-05: cursors told apart by
// shape, and more contrast on the dark board): your cursor, your word, a friend's cursor and word. A word is
// one object, so it gets one rect round the whole run, never per-cell borders that
// double up where squares meet. Module units throughout (GridModule); the camera
// scales them like everything else in the draw pass.

import CoreGraphics

public enum GridOutline {
    /// The stroke rect round a straight run of cells (a word, or a single square), for a
    /// stroke `lineWidth` wide. The stroke lands wholly inside the run, so it never
    /// bleeds onto a neighbor; on a side that meets the board's edge it also steps inside
    /// the closing frame, which is drawn last and would otherwise paint over it. `inset`
    /// nests one ring inside another (a friend on your cursor square). Nil for no cells,
    /// or when the ring is too thick for its run.
    public static func rect(
        around cells: Set<Int>, rows: Int, cols: Int, lineWidth: CGFloat, inset: CGFloat = 0
    ) -> CGRect? {
        guard cols > 0, let first = cells.first else { return nil }
        var minRow = first / cols
        var maxRow = minRow
        var minCol = first % cols
        var maxCol = minCol
        for cell in cells {
            minRow = min(minRow, cell / cols)
            maxRow = max(maxRow, cell / cols)
            minCol = min(minCol, cell % cols)
            maxCol = max(maxCol, cell % cols)
        }
        let unit = GridModule.unit
        let base = lineWidth / 2 + inset
        func edge(_ onBoardEdge: Bool) -> CGFloat {
            base + (onBoardEdge ? GridModule.frameStroke : 0)
        }
        let left = CGFloat(minCol) * unit + edge(minCol == 0)
        let top = CGFloat(minRow) * unit + edge(minRow == 0)
        let right = CGFloat(maxCol + 1) * unit - edge(maxCol == cols - 1)
        let bottom = CGFloat(maxRow + 1) * unit - edge(maxRow == rows - 1)
        guard right > left, bottom > top else { return nil }
        return CGRect(x: left, y: top, width: right - left, height: bottom - top)
    }
}
