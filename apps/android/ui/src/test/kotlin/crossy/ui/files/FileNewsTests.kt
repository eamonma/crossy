// What is said of files that were opened, in the website's words. Twin of iOS FileNewsTests.

package crossy.ui.files

import crossy.protocol.APIErrorCode
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clues
import crossy.protocol.LeftOut
import crossy.protocol.PuzzleView
import crossy.ui.CopyLists
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

internal fun addedPuzzle(id: String, duplicate: Boolean = false, leftOut: List<String> = emptyList()) = FileAnswer.Added(
    PuzzleView(id, ClientPuzzle(rows = 1, cols = 1, blocks = emptyList(), circles = emptyList(), clues = Clues(emptyList(), emptyList())), duplicate, leftOut),
)

class FileNewsTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun refused(code: APIErrorCode) = FileAnswer.Refused(FileRefusal.Server(code))

    @Test
    fun `one file that came whole needs no words`() {
        val news = FileNews(listOf("a.puz" to addedPuzzle("p")))
        assertEquals(emptyList<FileNews.Line>(), news.lines)
        assertNull(news.head)
        assertEquals(listOf("p"), news.puzzleIds)
        assertEquals(Copy.create.add.added(count = 1), news.sentence)
    }

    @Test
    fun `a puzzle they had already is said, and what was left out of a new one`() {
        val had = FileNews(listOf("a.puz" to addedPuzzle("p", duplicate = true, leftOut = listOf("shades"))))
        assertEquals(listOf(Copy.create.add.already), had.lines.map { it.says })
        assertFalse(had.isFailure)
        val new = FileNews(listOf("a.puz" to addedPuzzle("p", leftOut = listOf("shades", "pictures"))))
        val things = CopyLists.names(listOf(Copy.create.left.shades, Copy.create.left.pictures))
        assertEquals(listOf(Copy.create.add.without(things = things)), new.lines.map { it.says })
    }

    @Test
    fun `of several, the refused come first, under how many were added`() {
        val news = FileNews(
            listOf("a.puz" to addedPuzzle("1", leftOut = listOf("letters")), "b.puz" to refused(APIErrorCode.FILE_DAMAGED), "c.puz" to addedPuzzle("2")),
        )
        assertEquals("${Copy.create.add.added(count = 2)} · ${Copy.create.add.notAdded(count = 1)}", news.head)
        assertEquals(listOf("b.puz" to true, "a.puz" to false), news.lines.map { it.file to it.isRefusal })
        assertTrue(news.hasRefusals)
        assertFalse(FileNews(listOf("a.puz" to addedPuzzle("1", leftOut = listOf("letters")))).hasRefusals)
        assertEquals(listOf("1", "2"), news.puzzleIds)
        val none = FileNews(listOf("a" to refused(APIErrorCode.DIAGRAMLESS), "b" to refused(APIErrorCode.BARRED_GRID)))
        assertEquals(Copy.create.add.noneAdded, none.head)
    }

    @Test
    fun `one refused file is said by its reason, wherever they are`() {
        val news = FileNews(listOf("a.puz" to refused(APIErrorCode.PUZZLE_LOCKED)))
        assertNull(news.head)
        assertEquals(Copy.create.file.locked, news.sentence)
        assertTrue(news.isFailure)
        assertFalse(news.canTryAgain)
        assertTrue(FileNews(listOf("a.puz" to FileAnswer.Refused(FileRefusal.Offline))).canTryAgain)
    }

    @Test
    fun `everything left out has words of its own, and a new name is said once, as something`() {
        val all = LeftOut.entries.map { FileNews.without(listOf(it.wire)) }
        assertEquals(LeftOut.entries.size, all.toSet().size)
        val other = Copy.create.add.without(things = Copy.create.left.other)
        assertFalse(other in all)
        assertEquals(other, FileNews.without(listOf("new", "newer")))
        assertNull(FileNews.without(emptyList()))
    }

    @Test
    fun `each refusal is said by name`() {
        val codes = listOf(
            APIErrorCode.VALIDATION, APIErrorCode.FILE_TOO_BIG, APIErrorCode.FILE_DAMAGED, APIErrorCode.PUZZLE_LOCKED, APIErrorCode.SOLUTION_MISSING,
            APIErrorCode.NOT_A_CROSSWORD, APIErrorCode.BARRED_GRID, APIErrorCode.CLUES_MISMATCH, APIErrorCode.UNSOLVABLE_CELL, APIErrorCode.REBUS_TOO_LONG,
            APIErrorCode.OVERSIZE_GRID, APIErrorCode.AMBIGUOUS_SOLUTION, APIErrorCode.DEGENERATE_GRID, APIErrorCode.DIAGRAMLESS,
            APIErrorCode.FULL_ACCOUNT_REQUIRED, APIErrorCode.UNAUTHORIZED,
        )
        val sentences = codes.map { FileRefusal.Server(it).sentence } +
            listOf(FileRefusal.Offline, FileRefusal.Unreadable, FileRefusal.OtherFormat(".pdf")).map { it.sentence }
        assertEquals(sentences.size, sentences.toSet().size)
        assertFalse(Copy.create.error.notAdded in sentences)
        for (code in listOf(null, APIErrorCode.INTERNAL)) assertEquals(Copy.create.error.notAdded, FileRefusal.Server(code).sentence)
    }

    @Test
    fun `a refusal says what it knows`() {
        assertEquals(Copy.create.file.cutShort(count = 12), FileRefusal.Server(APIErrorCode.FILE_DAMAGED, clues = 12).sentence)
        assertEquals(Copy.create.file.damaged, FileRefusal.Server(APIErrorCode.FILE_DAMAGED, clues = 0).sentence)
        assertEquals(Copy.create.file.otherKind(kind = "sudoku"), FileRefusal.Server(APIErrorCode.NOT_A_CROSSWORD, kind = "sudoku").sentence)
    }
}
