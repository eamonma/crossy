// The twin of packages/studio/src/symmetry.ts, for a screen that shows where a black square would also go before it is put in.
// The desk puts them in.
package crossy.studio

/**
 * The other squares a black square goes in, under a symmetry by its name in a document: ascending, and never the square itself. A
 * turn or a diagonal needs a square grid. On any other, a quarter turn is a half turn and a diagonal has no partners.
 */
fun matching(square: Int, rows: Int, cols: Int, symmetry: String): List<Int> {
    val (row, col) = square / cols to square % cols
    val isSquare = rows == cols
    fun at(row: Int, col: Int) = row * cols + col
    val halfTurn = at(rows - 1 - row, cols - 1 - col)
    val partners = when (symmetry) {
        "rotational" -> listOf(halfTurn)
        "quarterTurn" -> if (isSquare) listOf(at(col, rows - 1 - row), halfTurn, at(cols - 1 - col, row)) else listOf(halfTurn)
        "leftRight" -> listOf(at(row, cols - 1 - col))
        "upDown" -> listOf(at(rows - 1 - row, col))
        "diagonal" -> if (isSquare) listOf(at(col, row)) else emptyList()
        "antiDiagonal" -> if (isSquare) listOf(at(cols - 1 - col, rows - 1 - row)) else emptyList()
        else -> emptyList()
    }
    return partners.distinct().filter { it != square }.sorted()
}
