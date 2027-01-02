// When each square is reached, for everything that comes over the squares and for the letters in a list.
package crossy.boards

import kotlin.math.hypot
import kotlin.math.sqrt

data class SquareGrid(val cols: Int, val rows: Int) {
    /** How much of one square has come when the whole is [p] of the way. */
    fun square(column: Int, row: Int, way: Way, p: Double): Double =
        if (way == Way.ONCE) gentle(p.coerceIn(0.0, 1.0))
        else settle(((p - late(column, row, way) * (1 - EACH)) / EACH).coerceIn(0.0, 1.0))

    /** The same for the square at [i] of a list: in its turn, unless a way is said. */
    internal fun listed(cells: List<Int>, i: Int, way: Way?, p: Double): Double =
        if (way == null) settle((p * cells.size - i).coerceIn(0.0, 1.0))
        else square(cells[i] % cols, cells[i] / cols, way, p)

    private fun late(column: Int, row: Int, way: Way): Double {
        val x = if (cols > 1) (column.toDouble() / (cols - 1)).coerceIn(0.0, 1.0) else 0.5
        val y = if (rows > 1) (row.toDouble() / (rows - 1)).coerceIn(0.0, 1.0) else 0.5
        return when (way) {
            Way.ONCE -> 0.0
            Way.TOP -> 0.86 * y + 0.14 * x
            Way.FOOT -> 0.86 * (1 - y) + 0.14 * x
            Way.LEFT -> 0.86 * x + 0.14 * y
            Way.RIGHT -> 0.86 * (1 - x) + 0.14 * y
            Way.CENTRE -> hypot(x - 0.5, y - 0.5) / sqrt(0.5)
            Way.SCATTER -> scattered(column, row)
        }
    }

    private companion object {
        /** How much of the time one square takes. */
        const val EACH = 0.28

        /** Looks like chance and is a rule: whole numbers of 32 bits, so that every platform has the same. */
        fun scattered(column: Int, row: Int): Double {
            var n = ((row + 128) * 256 + column + 128).toUInt()
            repeat(2) { n = (n xor (n shr 16)) * 73_244_475u }
            return (n xor (n shr 16)).toDouble() / 4_294_967_296.0
        }
    }
}
