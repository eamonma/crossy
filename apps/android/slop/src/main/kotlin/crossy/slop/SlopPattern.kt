// A pattern of black squares, and what it says by itself: its numbers and its entries, by the standard scan.
// Nothing here has anywhere to put a letter (INV-6).

package crossy.slop

public class SlopPattern(public val mask: List<String>) {
    /** [cells]: row by row from 0, first square first. */
    public data class Entry(val number: Int, val isAcross: Boolean, val cells: List<Int>)

    public val size: Int = mask.size

    /** The black squares. */
    public val blocks: Set<Int> = blocksOf(mask).toSet()
    public val numbers: Map<Int, Int>

    /** In number order, across before down where one number has both. */
    public val entries: List<Entry>

    init {
        fun isOpen(row: Int, col: Int) = row in 0 until size && col in 0 until size && row * size + col !in blocks
        val numbers = LinkedHashMap<Int, Int>()
        val entries = ArrayList<Entry>()
        for (cell in 0 until size * size) {
            val row = cell / size
            val col = cell % size
            if (!isOpen(row, col)) continue
            val across = !isOpen(row, col - 1) && isOpen(row, col + 1)
            val down = !isOpen(row - 1, col) && isOpen(row + 1, col)
            if (!across && !down) continue
            val number = numbers.size + 1
            numbers[cell] = number
            if (across) entries += Entry(number, true, (col until size).takeWhile { isOpen(row, it) }.map { row * size + it })
            if (down) entries += Entry(number, false, (row until size).takeWhile { isOpen(it, col) }.map { it * size + col })
        }
        this.numbers = numbers
        this.entries = entries
    }

    /** The clue a square is in, across first. */
    public fun entryAt(cell: Int): Entry? =
        entries.firstOrNull { it.isAcross && cell in it.cells } ?: entries.firstOrNull { cell in it.cells }

    public fun isOpen(cell: Int): Boolean = cell in 0 until size * size && cell !in blocks

    override fun equals(other: Any?): Boolean = other is SlopPattern && other.mask == mask
    override fun hashCode(): Int = mask.hashCode()

    internal companion object {
        fun blocksOf(mask: List<String>): List<Int> =
            mask.flatMapIndexed { row, line -> line.indices.filter { line[it] == '#' }.map { row * mask.size + it } }
    }
}

/** One black square of the picture. It keeps its identity from one pattern to the next, and slides. */
public data class SlopBlock(
    val id: Int,
    val cell: Int,
    /** False for one this pattern has no place for. */
    val isOn: Boolean,
) {
    public companion object {
        /** A square that is off waits a little longer to be used, so those on the board move first. */
        private const val OFF_COSTS = 6

        /** The same squares, moved to where [mask] has them. The list only grows, and a place in it is a
         *  square. */
        public fun moved(was: List<SlopBlock>, mask: List<String>): List<SlopBlock> {
            val size = mask.size
            val places = SlopPattern.blocksOf(mask)
            class Pair(val far: Int, val from: Int, val to: Int)
            val pairs = was.flatMapIndexed { from, block ->
                places.mapIndexed { to, place ->
                    val rows = block.cell / size - place / size
                    val cols = block.cell % size - place % size
                    Pair(rows * rows + cols * cols + (if (block.isOn) 0 else OFF_COSTS), from, to)
                }
            }.sortedWith(compareBy({ it.far }, { it.from }, { it.to }))
            val next = was.mapTo(ArrayList()) { it.copy(isOn = false) }
            val taken = HashSet<Int>()
            for (pair in pairs) {
                if (next[pair.from].isOn || !taken.add(pair.to)) continue
                next[pair.from] = SlopBlock(was[pair.from].id, places[pair.to], isOn = true)
            }
            places.forEachIndexed { to, place -> if (to !in taken) next += SlopBlock(next.size, place, isOn = true) }
            return next
        }
    }
}
