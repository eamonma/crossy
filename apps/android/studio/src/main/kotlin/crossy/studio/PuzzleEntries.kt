// The entries of a puzzle as its squares stand (INV-S3), for what this app decides with no desk: whether a puzzle can be
// published, and whether two devices' changes meet in one entry. What the grid and the panels draw is worked out by the
// desk. Pinned, as far as it goes, by vectors/studio/derive.json.
package crossy.studio

import crossy.engine.Bars
import crossy.engine.Direction
import crossy.engine.Entry
import crossy.engine.Pattern
import crossy.engine.numberGrid

internal class PuzzleEntry(
    val place: Place,
    val number: Int,
    val squares: List<Int>,
    /** Null until every square has a letter. */
    val letters: String?,
) : Unlogged()

internal class PuzzleEntries(document: StudioDocument) : Unlogged() {
    /** Across then down, each by number. */
    val all: List<PuzzleEntry>
    private val numbers: Map<Place, Int>

    init {
        val squares = document.squares
        fun indexes(test: (Square) -> Boolean) = squares.indices.filter { test(squares[it]) }.toSet()
        val structure = numberGrid(
            Pattern(
                cols = document.cols,
                rows = document.rows,
                blocks = indexes { it.kind == Square.Kind.BLOCK },
                voids = indexes { it.kind == Square.Kind.VOID },
                bars = indexes { it.hasBar }.associateWith { Bars(squares[it].barRight, squares[it].barBelow) },
            ),
        )
        fun read(entry: Entry): PuzzleEntry {
            val first = entry.squares.first()
            val letters = entry.squares.map { squares[it].fill }
            return PuzzleEntry(
                place = Place(
                    dir = if (entry.direction == Direction.ACROSS) Dir.ACROSS else Dir.DOWN,
                    row = first / document.cols,
                    col = first % document.cols,
                ),
                number = entry.number,
                squares = entry.squares,
                letters = if (null in letters) null else letters.joinToString(""),
            )
        }
        all = (structure.across + structure.down).map(::read)
        numbers = all.associate { it.place to it.number }
    }

    /** The number of the entry that starts at a place today. */
    fun numberAt(place: Place): Int? = numbers[place]
}
