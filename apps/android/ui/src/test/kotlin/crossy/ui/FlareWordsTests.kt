// What a flare says (design/solve/FLARE.md F5, F11, F12, F14, F15, F18), built from the catalog's
// whole sentences (copy/room.yaml room.flare, copy/solve.yaml solve.clueTag and solve.clueName,
// common.list), pinned against the accessors rather than their English where the English is not
// the point.

package crossy.ui

import androidx.compose.ui.text.AnnotatedString
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class FlareWordsTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val clue = FlareClue(number = 12, isAcross = true, prose = AnnotatedString("Giver, no strings"), cells = listOf(1, 2, 3))
    private val names = mapOf("mara" to "Mara", "jun" to "Jun")

    private fun words(vararg callers: String) =
        FlareWords(callers.map { FlareCaller(it, 1) }, clue) { names[it] }

    @Test
    fun oneCallerIsHere_F11() {
        assertEquals("Mara is here", words("mara").here)
        assertEquals("12A", words("mara").tag)
    }

    @Test
    fun aJoinedFlareNamesEveryoneCallingIt_inTheOrderTheyCalled_F14() {
        assertEquals("Mara and Jun are here", words("mara", "jun").here)
        assertEquals(Copy.room.flare.here(names = Copy.common.list.two(first = "Mara", second = "Jun"), count = 2), words("mara", "jun").here)
    }

    @Test
    fun aSenderWithNoKnownNameIsAnUnnamedPerson_F15() {
        assertEquals(Copy.room.flare.here(names = Copy.common.someone, count = 1), words("ghost").here)
    }

    @Test
    fun itAnnouncesWhoWhereAndTheClue_F18() {
        assertEquals("Mara is here, on 12 Across: Giver, no strings", words("mara").announce)
        assertEquals(
            Copy.room.flare.announce(names = Copy.common.list.two(first = "Mara", second = "Jun"), count = 2, label = "12 Across", clue = "Giver, no strings"),
            words("mara", "jun").announce,
        )
    }

    @Test
    fun theLineGoesToTheClueByItsSpokenName_F12() {
        assertEquals("Go to 12 Across", words("mara").goTo)
        assertEquals("Back to 3 Down", FlareWords.back(FlareClue(3, false, AnnotatedString("Column"), listOf(2, 7))))
    }

    @Test
    fun theSenderSeesOneQuietLine_F5() {
        assertEquals("Called the room to 12 Across", FlareWords.sent(clue))
    }
}
