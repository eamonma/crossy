package crossy.studio

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

/** Where a black square would also go, against where the program the app ships with puts them. */
class SymmetryTests {
    private val symmetries = listOf("none", "rotational", "quarterTurn", "leftRight", "upDown", "diagonal", "antiDiagonal")

    @Test
    fun aBlackSquaresMatchesAreTheOnesTheDeskAdds() {
        for (symmetry in symmetries) for ((rows, cols) in listOf(3 to 3, 4 to 4, 3 to 5, 4 to 2)) {
            val grid = List(rows) { "\"${".".repeat(cols)}\"" }.joinToString(",")
            val empty = draw("""{"grid":[$grid],"rules":{"symmetry":"$symmetry"}}""")
            for (square in 0 until rows * cols) {
                val after = opened(StudioRules.after(empty, readJson("""[{"type":"addBlock","squares":[$square]}]""")!!))
                val black = after.squares.indices.filter { !after.squares[it].isOpen }
                assertEquals(black, (matching(square, rows, cols, symmetry) + square).sorted(), "$symmetry, $square of $rows by $cols")
            }
        }
    }
}
