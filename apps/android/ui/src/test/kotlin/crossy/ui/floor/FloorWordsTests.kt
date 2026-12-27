package crossy.ui.floor

import crossy.protocol.CrewSolve
import crossy.protocol.CrewTile
import crossy.ui.CopyLists
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewWords
import crossy.ui.crews.Sample
import java.util.Locale
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** What is said of the floor, on the card, on a puzzle's back and to a screen reader. The twin of iOS
 *  FloorWordsTests. */
class FloorWordsTests {
    private val words = FloorWords(listOf(Sample.maya, Sample.theo, Sample.priya), you = "theo")

    private fun tile(
        by: List<String> = listOf("maya", "theo"), others: Int = 0, seconds: Double? = 2460.0, open: Boolean = true, lead: CrewTile.Lead? = null,
        people: List<CrewTile.Painter> = listOf(CrewTile.Painter("maya", 0), CrewTile.Painter(null, 4)),
    ) = CrewTile(
        number = 1, stone = CrewTile.Place(0, 12), face = Sample.face(), solve = CrewSolve(seconds, by, others),
        completedAt = "2026-12-22T12:00:00.000Z", open = open, people = people, squares = listOf(0, 0, null, 0, 0, 0, null, 0, 0),
        order = listOf(0, 1, 3, 4, 5, 7, 8), lead = lead,
    )
    private val day = FloorWords.day("2026-12-22T12:00:00.000Z")
    private val laid = Copy.crews.laid

    @Test
    fun `a puzzle is its name, its day and who was there, and up in the hand how long it took`() {
        assertTrue("2026" in day && "December" in day, day)
        assertEquals(FloorSaid("Loose Change", listOf(day, "Maya Lindqvist and You")), words.puzzle(tile()))
        assertEquals(
            listOf(
                laid.solvedOn(date = day, time = CrewWords.time(2460.0)),
                CopyLists.names(listOf("Maya Lindqvist", "You", Copy.crews.page.together.others(count = 1))),
            ),
            words.puzzle(tile(others = 1), isUp = true).lines,
        )
        assertEquals(day, words.puzzle(tile(seconds = null), isUp = true).lines.first())
    }

    @Test
    fun `the day is in the reader's own order`() {
        val was = Locale.getDefault()
        try {
            Locale.setDefault(Locale.UK)
            assertEquals("22 December 2026", FloorWords.day("2026-12-22T12:00:00.000Z"))
        } finally {
            Locale.setDefault(was)
        }
    }

    @Test
    fun `pressed by whoever had no seat, it says why it does not open`() {
        assertEquals(FloorSaid("Loose Change", listOf(laid.closed)), words.closed(tile(open = false)))
    }

    @Test
    fun `an animal says its title and whom it is for`() {
        val mine = words.animal(tile(lead = CrewTile.Lead("ice-breaker", listOf(0), cell = 0)))!!
        assertEquals(Copy.endgame.title.iceBreaker.name, mine.title)
        assertEquals("Maya Lindqvist", mine.lines.first())
        val room = words.animal(tile(lead = CrewTile.Lead("wave", emptyList(), cell = null)))!!
        assertEquals("Maya Lindqvist and You", room.lines.first(), "a title of the whole room is everybody's")
        val left = words.animal(tile(lead = CrewTile.Lead("closer", listOf(1), cell = 0)))!!
        assertEquals(Copy.crews.page.together.others(count = 1), left.lines.first(), "somebody who has left is not named")
        assertNull(words.animal(tile(lead = CrewTile.Lead("a-new-one", listOf(0), cell = 0))))
    }

    @Test
    fun `turned back, it says the day and which was newest`() {
        val back = FloorWords.night(5, of = 9, newest = tile())
        assertEquals(day, back.title)
        assertEquals(laid.newest(title = "Loose Change"), back.lines.last())
        assertEquals(laid.today, FloorWords.night(9, of = 9, newest = tile()).title)
        assertEquals(laid.before, FloorWords.night(0, of = 9, newest = null).title)
        assertEquals(laid.turnBack, FloorWords.table(9).lines.last())
    }

    @Test
    fun `the back has six names at most and counts the rest, and every square that had a letter`() {
        val many = (0 until 9).map { Sample.person("p$it", "Person $it", slot = it) }
        val back = FloorWords(many, you = "p0").pressed(tile(by = many.map { it.userId }))
        assertEquals(6, back.names.size)
        assertEquals(Copy.crews.you, back.names.first())
        assertEquals(Copy.crews.more(count = 4), back.names.last())
        assertEquals(laid.all(count = 7), back.foot)
    }

    @Test
    fun `to a screen reader a puzzle is all of it in one breath`() {
        val said = words.all(tile(lead = CrewTile.Lead("closer", listOf(0), cell = 0)))
        for (part in listOf("Loose Change", day, "Maya Lindqvist", Copy.endgame.title.closer.name)) assertTrue(part in said, part)
    }

    /** What the card says for each thing there is to look at. */
    @Test
    fun `the card says what is looked at, and a press or a play before that`() {
        val tiles = mapOf(1 to tile(), 2 to tile(open = false))
        fun said(change: FloorSight.() -> Unit) = FloorSight().apply(change).said(words, tiles, count = 2)
        assertNull(said {})
        assertEquals(words.puzzle(tile()), said { looking = FloorSight.Looking.Puzzle(0) })
        assertEquals(words.puzzle(tile(), isUp = true), said { looking = FloorSight.Looking.Puzzle(0); held = 0 })
        assertEquals(words.closed(tile()), said { looking = FloorSight.Looking.Puzzle(1); held = 1; isPressed = true })
        assertEquals(words.played(tile(), 3), said { looking = FloorSight.Looking.Puzzle(0); held = 0; placed = 3 })
        assertEquals(FloorWords.table(2), said { looking = FloorSight.Looking.Table(2); isTableFresh = true })
        assertEquals(FloorWords.night(1, of = 2, newest = tile()), said { looking = FloorSight.Looking.Table(1) })
        assertEquals(FloorSaid(laid.soundOn), said { looking = FloorSight.Looking.Puzzle(0); hasRung = true; hasSound = true })
        assertNull(said { looking = FloorSight.Looking.Puzzle(0); isPlaying = true })
        assertNull(said { looking = FloorSight.Looking.Puzzle(0); hasGivenUp = true })
        assertNull(said { looking = FloorSight.Looking.Puzzle(7) }, "one whose page has not come")
    }
}
