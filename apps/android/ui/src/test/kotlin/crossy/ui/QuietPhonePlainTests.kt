// The quiet phone keeps everything plain until its reveal is over (design/post-game/ENDGAME.md
// rulings 50 and 52): with a TV in the room the log under the board shows no one's colour, everyone in
// the ground's number ink. Twin of the web's plainPeople and iOS's EndgamePeople.plain.
package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Test

class QuietPhonePlainTests {
    private val roster = listOf(
        EndgamePerson("u1", "Ada", "#E5484D"),
        EndgamePerson("u2", "Bo", "#3E63DD"),
    )

    @Test
    fun ruling52_thePlainLogKeepsEveryNameAndDrawsEveryoneInTheNumberInk() {
        for (ground in GridGround.entries) {
            val people = EndgamePeople(roster, ground)
            val plain = people.plain()
            assertEquals("Ada", plain.nameOf("u1"))
            assertEquals("Bo", plain.nameOf("u2"))
            for (id in listOf("u1", "u2", "someone-gone", null)) {
                assertEquals(ground.tokens.number, plain.colorOf(id), "$ground: no one's colour")
            }
            assertNotEquals(ground.tokens.number, people.colorOf("u1"), "the people it came from keep theirs")
        }
    }
}
