package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.KeystrokesResponse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

// A square may be right in more than one way (PROTOCOL.md section 10, "Either"). The ways are the server's alone and no
// client is told of them (INV-6), so this app runs none of vectors/either, as its README says. What reaches it is a log in
// which one right answer can take another's place. This holds that nothing here takes a second right answer for a mistake
// that was mended, or for a new owner.
class EitherAnswerTests {
    private fun typed(cell: Int, by: String, value: String, at: Double, correct: Boolean = true, first: Boolean = false) =
        EndgameKeystroke(cell, by, value, at, correct, first)

    private val log = PlayLog(
        KeystrokesResponse(
            durationSeconds = 9.0,
            events = listOf(typed(0, "ann", "A", 1.0, first = true), typed(1, "ann", "T", 2.0, first = true), typed(0, "bo", "U", 5.0)),
            rows = emptyList(),
        ),
    )

    @Test
    fun anotherRightAnswerStandsInItsPlace_andMovesNeitherTheCountNorTheOwner_PROTOCOL10() {
        assertEquals(listOf(0, 1, 2, 2), (0..3).map(log::placedAt))
        assertEquals("ann", log.ownerOf(0))
        assertEquals("U", log.standing(0, 3)?.value)
        assertEquals(true, log.standing(0, 3)?.correct)
    }

    @Test
    fun aWordsStoryTellsOfNoMistake_PROTOCOL10() {
        val story = WordStory(ClueRef(1, Direction.ACROSS), cells = listOf(0, 1), keys = log.events, finishedAt = 2.0)
        assertEquals(emptyList<Int>(), story.goes.indices.filter(story::eventful))
    }
}
