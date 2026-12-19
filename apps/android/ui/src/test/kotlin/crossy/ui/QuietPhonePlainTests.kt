// The quiet phone keeps everything plain until its reveal is over (design/post-game/ENDGAME.md
// rulings 50 and 52): with a TV in the room the log under the board and the live finish's bloom show
// no one's colour, everyone in the ground's number ink. Twin of the web's plainPeople and plainRoster
// and iOS's EndgamePeople.plain and MosaicWash.plain.
package crossy.ui

import crossy.design.RGBColor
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

    @Test
    fun ruling52_aPlainWashPaintsEveryOwnedSquareInOneNeutral() {
        val ada = RGBColor(229, 72, 77)
        val bo = RGBColor(62, 99, 221)
        val neutral = GridGround.STUDIO.tokens.number
        val wash = MosaicWash(colors = mapOf(0 to ada, 3 to bo, 7 to ada), startedAt = 12.0, writers = mapOf(0 to "u1", 3 to "u2", 7 to "u1"), settled = true)
        val plain = wash.plain(neutral)
        assertEquals(mapOf(0 to neutral, 3 to neutral, 7 to neutral), plain.colors)
        assertEquals(wash.copy(colors = plain.colors), plain, "the same wash, the same clock and owners")
    }
}
