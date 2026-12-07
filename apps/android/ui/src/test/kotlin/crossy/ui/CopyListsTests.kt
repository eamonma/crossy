// Lists in a sentence (docs/design/copy-catalog.md §8, common.list): two parts join with
// common.list.two; a longer list folds all but the last with common.list.series, right to left, then
// closes with common.list.last. The joins are the catalog's; these tests pin the fold against the
// accessors, so a translated join reorders without a code change.

package crossy.ui

import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class CopyListsTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val series = Copy.common.list::series

    @Test
    fun aListOfNamesFoldsTwoSeriesAndLast_copyCatalog() {
        assertEquals("", CopyLists.names(emptyList()))
        assertEquals("Ana", CopyLists.names(listOf("Ana")))
        assertEquals(Copy.common.list.two(first = "Ana", second = "Ben"), CopyLists.names(listOf("Ana", "Ben")))
        assertEquals(
            Copy.common.list.last(rest = series("Ana", "Ben"), last = "Cleo"),
            CopyLists.names(listOf("Ana", "Ben", "Cleo")),
        )
        assertEquals(
            Copy.common.list.last(rest = series("Ana", series("Ben", series("Cleo", "Dan"))), last = "Eve"),
            CopyLists.names(listOf("Ana", "Ben", "Cleo", "Dan", "Eve")),
        )
    }

    @Test
    fun aNameHoldingTheJoinsOwnCommaStaysWhole_copyCatalog() {
        // Names are data: a comma inside one is never split or re-joined.
        assertEquals(Copy.common.list.two(first = "Smith, J", second = "Ana"), CopyLists.names(listOf("Smith, J", "Ana")))
        assertEquals(
            Copy.common.list.last(rest = series("Ana", "Smith, J"), last = "Eve"),
            CopyLists.names(listOf("Ana", "Smith, J", "Eve")),
        )
    }

    @Test
    fun aSeriesFoldsRightToLeft_copyCatalog() {
        assertEquals("", CopyLists.series(emptyList()))
        assertEquals("Ana", CopyLists.series(listOf("Ana")))
        assertEquals(series("Ana", "Ben"), CopyLists.series(listOf("Ana", "Ben")))
        assertEquals(series("Ana", series("Ben", "Cleo")), CopyLists.series(listOf("Ana", "Ben", "Cleo")))
    }
}
