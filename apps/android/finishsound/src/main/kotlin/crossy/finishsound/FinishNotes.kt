// The notes a finished puzzle plays, read from its black squares (vectors/finish-sound/README.md). The twin of
// packages/finish-sound/src/notes.ts. It is never given a letter, so nothing here could tell one (INV-6).

package crossy.finishsound

/** What of a puzzle is read. Squares are counted from 0 along each row. */
data class FinishGrid(val cols: Int, val rows: Int, val blocks: Set<Int>)

/**
 * @property note as MIDI numbers it, which is also the name of its file
 * @property at milliseconds after the piece begins
 * @property left what its file is multiplied by in the left ear
 * @property right and in the right
 * @property squares the squares it is read from, in the order they are read
 */
data class FinishNote(val note: Int, val at: Int, val left: Double, val right: Double, val squares: List<Int>)

object FinishNotes {
    /** When the last chord lands, in milliseconds after the piece begins. */
    const val LANDS_AT = 1660

    private val UP = listOf(0, 2, 5, 7, 10, 12, 14).map { 74 + it }
    private val DOWN = listOf(0, 2, 7, 9, 12, 14).map { 81 - it }

    /** Every note there is a file for, the lowest first. */
    val all: List<Int> = (UP + DOWN).distinct().sorted()

    /** When a note is struck, and how loud in each ear. */
    private class Beat(val at: Int, val left: Double, val right: Double)

    private val BEATS = listOf(
        Beat(10, 0.784, 0.527), Beat(170, 0.569, 0.422), Beat(335, 0.548, 0.449), Beat(510, 0.525, 0.476),
        Beat(720, 0.66, 0.677), Beat(905, 0.467, 0.533), Beat(1105, 0.435, 0.56), Beat(1335, 0.397, 0.587),
    )
    private val SMALL_BEATS = listOf(
        Beat(10, 0.784, 0.527), Beat(235, 0.561, 0.433), Beat(475, 0.53, 0.471),
        Beat(720, 0.66, 0.677), Beat(985, 0.454, 0.544), Beat(1300, 0.403, 0.583),
    )

    /** A puzzle this small one way is read by its columns too. */
    private const val SMALL = 8

    fun read(grid: FinishGrid): List<FinishNote> = when {
        grid.cols <= 0 || grid.rows <= 0 -> emptyList()
        minOf(grid.cols, grid.rows) <= SMALL -> bothWays(grid)
        else -> rows(grid)
    }

    private fun rows(grid: FinishGrid): List<FinishNote> {
        var rested = false
        return BEATS.mapIndexedNotNull { i, beat ->
            val r = spread(grid.rows, i, BEATS.size)
            val isAbove = 2 * r < grid.rows - 1
            val squares = run(if (isAbove) row(r, grid) else row(r, grid).reversed(), grid)
            rested = !rested && (squares.isEmpty() || squares.size == grid.cols)
            if (rested || squares.isEmpty()) null
            else struck(beat, if (isAbove) UP else DOWN, maxOf(1, squares.size - 2), squares)
        }
    }

    private fun bothWays(grid: FinishGrid): List<FinishNote> = SMALL_BEATS.mapIndexedNotNull { i, beat ->
        val k = i % 3
        val isAcross = i < 3
        val line = if (isAcross) row(spread(grid.rows, k, 3), grid)
        else (grid.rows - 1 downTo 0).map { it * grid.cols + spread(grid.cols, k, 3) }
        val squares = run(line, grid)
        if (squares.isEmpty()) null
        else struck(beat, if (isAcross) UP else DOWN, k + line.size - squares.size, squares)
    }

    private fun struck(beat: Beat, scale: List<Int>, step: Int, squares: List<Int>) =
        FinishNote(scale[minOf(scale.size - 1, step)], beat.at, beat.left, beat.right, squares)

    private fun row(r: Int, grid: FinishGrid): List<Int> = List(grid.cols) { r * grid.cols + it }

    /** From the first square of a line that is not black up to the next that is. */
    private fun run(line: List<Int>, grid: FinishGrid): List<Int> =
        line.dropWhile { it in grid.blocks }.takeWhile { it !in grid.blocks }

    /** The [k]th of [of] lines spread evenly over [count], a half rounded up. */
    private fun spread(count: Int, k: Int, of: Int): Int = (2 * k * (count - 1) + of - 1) / (2 * (of - 1))
}
