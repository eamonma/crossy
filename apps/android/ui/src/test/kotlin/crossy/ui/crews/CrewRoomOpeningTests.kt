package crossy.ui.crews

import androidx.compose.ui.geometry.Rect
import crossy.ui.copy.EnglishCopy
import crossy.ui.crews.CrewChair.Stands.ASKED
import crossy.ui.crews.CrewChair.Stands.BACK
import crossy.ui.crews.CrewChair.Stands.UP
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

// Who has a place at a crew's board as its room opens, and where. Twin of iOS RoomPeopleTableTests.

class CrewRoomOpeningTests {
    @BeforeEach
    fun setUp() = EnglishCopy.install()

    private fun stands(arrival: CrewRoomArrival, vararg here: String) = arrival.chairs(here.toSet()).map { it.stands }

    @Test
    fun `whoever started the game sees an outline for each still to come, and their place taken`() {
        val arrival = CrewRoomArrival(Sample.brief(), you = "maya", hasStarted = true)
        assertEquals(listOf(UP, ASKED, ASKED), stands(arrival))
        assertEquals(listOf(UP, ASKED, UP), stands(arrival, "maya", "priya"))
    }

    @Test
    fun `whoever joins a game sees who is there`() {
        val arrival = CrewRoomArrival(Sample.brief(), you = "maya", hasStarted = false)
        assertEquals(listOf(UP, UP, BACK), stands(arrival, "theo"))
    }

    // The crew's own question is nothing to the room: someone asked into the crew plays like the rest.
    @Test
    fun `somebody only asked into the crew takes their place like anyone`() {
        val crew = Sample.brief("c", null, listOf(Sample.maya, Sample.person("wes", "Wes", asked = true)))
        assertEquals(listOf(UP, UP), stands(CrewRoomArrival(crew, you = "maya", hasStarted = false), "wes"))
    }

    @Test
    fun `everyone from one to twelve has one place, and the reader is at the foot`() {
        for (count in 1..12) {
            val chairs = List(count) { CrewChair("$it", "", "", slot = 0, stands = UP) }
            val places = CrewBoardPlace.around(chairs, you = "${count / 2}")
            assertEquals(count, places.map { it.chair.id }.toSet().size)
            assertEquals("${count / 2}", places.first().chair.id)
            assertEquals(CrewBoardPlace.Side.FOOT, places.first().side)
        }
    }

    // The room's own board, drawn smaller: every chair has to be inside the board's band, and off the board.
    @Test
    fun `the small board leaves every chair clear of the board and inside the band`() {
        val band = Rect(0f, 4f, 411f, 440f)
        for ((rows, cols) in listOf(15 to 15, 5 to 5, 21 to 15, 7 to 13)) {
            val cell = minOf(band.width / cols, band.height / rows)
            val full = Rect(0f, band.bottom - cell * rows, cell * cols, band.bottom).translate((band.width - cell * cols) / 2, 0f)
            val small = CrewRoomShape.small(band, full)
            assertEquals(full.width / full.height, small.width / small.height, 0.001f)
            assertEquals(band.center.x, small.center.x, 0.01f)
            assertEquals(band.center.y, small.center.y, 0.01f)
            val chair = CrewRoomShape.chair(small)
            for (stands in listOf(UP, ASKED)) for (side in CrewBoardPlace.Side.entries) {
                val middle = CrewRoomShape.middle(small, side, along = 0.5f, stands = stands)
                val box = Rect(middle, chair / 2)
                assertTrue(box.left >= band.left && box.right <= band.right && box.top >= band.top && box.bottom <= band.bottom, "$rows by $cols $side $stands")
                assertTrue(middle !in small, "$rows by $cols $side $stands")
            }
        }
    }
}
