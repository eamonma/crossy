// The endgame's sources hold no wording: every word on the surface reads Copy (copy/endgame.yaml and
// the solve and analysis lines it borrows). The one kind of literal allowed is wire data, the keys of
// the sentence table, which EndgameCopy.kt binds to their accessors.

package crossy.ui

import crossy.store.endgame.PickSentences
import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class EndgameCopyRatchetTests {
    private val files = listOf(
        "EndgameBoard.kt", "EndgameCopy.kt", "EndgameMoments.kt", "EndgameParts.kt",
        "EndgamePlay.kt", "EndgameRoom.kt", "EndgameWord.kt",
    )

    /** Data, not wording: the sentence keys and their argument names, and the wire's two axes. */
    private val data = PickSentences.KEYS.keys + PickSentences.KEYS.values.flatMap { it.keys } + setOf("across", "down")

    @Test
    fun theEndgameSourcesHoldNoWording_copyCatalog() {
        val found = files.flatMap { name ->
            val source = File(CopyRatchet.uiSources, name).readText()
            (CopyRatchet.literalsIn(source, data) + CopyRatchet.wordingIn(source).filterNot { it in data })
                .distinct()
                .map { "$name: \"$it\"" }
        }
        assertEquals(emptyList<String>(), found, "endgame wording belongs in copy/endgame.yaml")
    }
}
