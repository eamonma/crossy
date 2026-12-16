// Which word a clear tap on the board opens (design/post-game/ENDGAME-SURFACE.md section 2.7): the
// same square again opens the crossing word, a square in the word under the line opens that word
// (a pick on the line opens the first word its sentences name through the square), an open word
// keeps its direction, and a first touch opens across (Android; section 2.7 open question 2).
// Twin of apps/web/src/endgame/wordPick.ts, held to the same cases.

package crossy.ui

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.WirePick
import crossy.store.endgame.LogRow
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.RowWord
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class BoardWordTests {
    // A 3x3 with no blocks: 1A 0,1,2; 4A 3,4,5; 7A 6,7,8; 1D 0,3,6; 2D 1,4,7; 3D 2,5,8.
    private fun ref(n: Int, d: Direction) = ClueRef(n, d)
    private fun word(n: Int, d: Direction, cells: List<Int>) = RowWord(ref(n, d), cells, emptyList())
    private val a1 = word(1, Direction.ACROSS, listOf(0, 1, 2))
    private val a4 = word(4, Direction.ACROSS, listOf(3, 4, 5))
    private val d1 = word(1, Direction.DOWN, listOf(0, 3, 6))
    private val d2 = word(2, Direction.DOWN, listOf(1, 4, 7))
    private val words = listOf(d2, a4, a1, d1)

    private fun pickRow(cells: List<Int>, vararg clues: ClueRef) = LogRow.Pick(
        10.0,
        RenderedPick(WirePick("p", "p", 10.0, 10.0, cells, emptyList()), emptyList(), "", clues.toList()),
    )

    @Test
    fun `ENDGAME-SURFACE 2_7 rule 4 a first touch opens across on Android`() {
        assertEquals(a4, boardWord(4, words, line = null, open = null, tapped = null))
        assertEquals(d1, boardWord(6, listOf(d1), line = null, open = null, tapped = null))
    }

    @Test
    fun `ENDGAME-SURFACE 2_7 rule 1 the same square again opens the crossing word`() {
        assertEquals(d2, boardWord(4, words, line = null, open = a4.clue, tapped = 4))
        assertEquals(a4, boardWord(4, words, line = null, open = d2.clue, tapped = 4))
    }

    @Test
    fun `ENDGAME-SURFACE 2_7 rule 2 a square in the word row under the line opens that word`() {
        val line = LogRow.Word(5.0, 3, listOf(d2))
        assertEquals(d2, boardWord(4, words, line, open = null, tapped = null))
        // A square outside the line's words falls through to the first touch.
        assertEquals(a1, boardWord(0, words, line, open = null, tapped = null))
    }

    @Test
    fun `ENDGAME-SURFACE 2_7 rule 2 a moment on the line opens the first word it names through the square`() {
        val line = pickRow(listOf(1, 4), ref(4, Direction.ACROSS), ref(2, Direction.DOWN))
        // 4 Across does not run through square 1; 2 Down does.
        assertEquals(d2, boardWord(1, words, line, open = null, tapped = null))
        assertEquals(a4, boardWord(4, words, line, open = null, tapped = null))
        // A square the pick does not light is a first touch.
        assertEquals(a4, boardWord(5, words, line, open = null, tapped = null))
    }

    @Test
    fun `ENDGAME-SURFACE 2_7 rule 3 an open word keeps its direction`() {
        assertEquals(d1, boardWord(3, words, line = null, open = d2.clue, tapped = 4))
        assertEquals(a1, boardWord(1, words, line = null, open = a4.clue, tapped = 4))
    }

    @Test
    fun `ENDGAME-SURFACE 2_7 a square with no word opens nothing`() {
        assertNull(boardWord(8, words, line = null, open = null, tapped = null))
    }
}
