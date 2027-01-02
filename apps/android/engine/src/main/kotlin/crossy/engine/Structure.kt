// Which squares make an entry, and its number: standard crossword numbering from the grid pattern alone
// (vectors/v1/numbering). Twin of packages/engine/src/structure.ts. A board draws the numbers its puzzle carries; this
// is for a grid that is being made. It uses the constructors' words (square, entry), as its twins do.

package crossy.engine

/** Everything that decides where entries run. */
data class Pattern(
    val cols: Int,
    val rows: Int,
    val blocks: Set<Int>,
    /** Squares that are not part of the grid. */
    val voids: Set<Int> = emptySet(),
    val bars: Map<Int, Bars> = emptyMap(),
)

/** A bar on a square's right edge, its bottom edge, or both. */
data class Bars(val right: Boolean = false, val below: Boolean = false)

/** A numbered run of two or more squares, first to last. */
data class Entry(val number: Int, val direction: Direction, val squares: List<Int>)

data class Structure(
    /** The number in each square that starts an entry. */
    val numbers: Map<Int, Int>,
    /** Each in number order. */
    val across: List<Entry>,
    val down: List<Entry>,
)

/**
 * Number a pattern. Row by row, a square gets the next number when it starts an entry across or down. A run ends at a
 * black square, a void, a bar or the edge; a run of one square is not an entry and has no number.
 */
fun numberGrid(pattern: Pattern): Structure {
    val cols = pattern.cols
    val last = cols * pattern.rows - 1
    fun isOpen(square: Int) = square !in pattern.blocks && square !in pattern.voids

    // Whether one entry holds a square and the next one along the axis.
    fun runsRight(square: Int) = square % cols < cols - 1 && isOpen(square) && isOpen(square + 1) &&
        pattern.bars[square]?.right != true
    fun runsDown(square: Int) = square + cols <= last && isOpen(square) && isOpen(square + cols) &&
        pattern.bars[square]?.below != true
    fun run(start: Int, stride: Int, runsOn: (Int) -> Boolean): List<Int> {
        val squares = mutableListOf(start)
        while (runsOn(squares.last())) squares += squares.last() + stride
        return squares
    }

    val numbers = LinkedHashMap<Int, Int>()
    val across = mutableListOf<Entry>()
    val down = mutableListOf<Entry>()
    for (square in 0..last) {
        val startsAcross = runsRight(square) && !(square % cols > 0 && runsRight(square - 1))
        val startsDown = runsDown(square) && !(square >= cols && runsDown(square - cols))
        if (!startsAcross && !startsDown) continue
        val number = numbers.size + 1
        numbers[square] = number
        if (startsAcross) across += Entry(number, Direction.ACROSS, run(square, 1, ::runsRight))
        if (startsDown) down += Entry(number, Direction.DOWN, run(square, cols, ::runsDown))
    }
    return Structure(numbers, across, down)
}
