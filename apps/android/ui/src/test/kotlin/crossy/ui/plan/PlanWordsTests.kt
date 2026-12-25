package crossy.ui.plan

import crossy.protocol.LimitUsage
import crossy.protocol.Plan
import crossy.protocol.UsedPuzzle
import crossy.protocol.WireTime
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.crews.CrewsScreen
import java.time.ZoneId
import java.util.Locale
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

// What the screens say of a plan, the squares under the words, and where the card may stand. Twin of iOS
// PlanWordsTests.

class PlanWordsTests {
    private val now = WireTime.milliseconds("2026-12-24T15:00:00Z")!!
    private val newYork = PersonClock(ZoneId.of("America/New_York"), Locale.US, is24Hour = false)

    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun reset(iso: String?, clock: PersonClock = newYork) = PlanWords.reset(iso, now, clock)
    private fun limit(count: Int, hours: Int, left: Int = 1): LimitUsage =
        PlanMade.usage(count = count, hours = hours, left = left).limits.single()

    @Test
    fun `when the count resets, by the person's own clock`() {
        assertNull(reset(null))
        assertEquals("Resets at 4:11 PM", reset("2026-12-24T21:10:20.000Z"), "to the minute after")
        // Christmas in London, and still the day before here.
        assertEquals("Resets at 10:00 PM", reset("2026-12-25T03:00:00.000Z"))
        assertEquals("Resets tomorrow at 9:00 AM", reset("2026-12-25T14:00:00.000Z"))
        assertEquals("Resets January 20", reset("2027-01-20T15:00:00.000Z"))
        assertNull(reset("2026-12-24T14:00:00.000Z"), "a time that has passed is no reset to wait for")
    }

    @Test
    fun `a phone set to 24 hours says 24 hours`() {
        assertEquals("Resets at 16:11", reset("2026-12-24T21:10:20.000Z", newYork.copy(is24Hour = true)))
    }

    @Test
    fun `what a plan has, and what is left`() {
        assertEquals("5 a day", PlanWords.every(limit(5, 24)))
        assertEquals("2 a month", PlanWords.every(limit(2, 720)))
        assertEquals("3 every 8 hours", PlanWords.every(limit(3, 8)))
        assertEquals("5 Slop puzzles a day", PlanWords.has(limit(5, 24)))
        assertEquals("1 Slop puzzle a day", PlanWords.has(limit(1, 24)))
        assertEquals("3 left", PlanWords.left(limit(5, 24, left = 3)))
        assertEquals(Copy.plan.noneLeft, PlanWords.left(limit(5, 24, left = 0)))
        assertEquals("5 a day", PlanWords.line(limit(5, 24), now, newYork))
        assertEquals(
            "5 a day. Resets tomorrow at 9:00 AM.",
            PlanWords.line(limit(5, 24).copy(resetsAt = "2026-12-25T14:00:00.000Z"), now, newYork),
        )
        assertEquals("Resets at 10:10 a.m.", PlanWords.sentence("Resets at 10:10 a.m."))
        assertEquals(Copy.plan.name.free, PlanWords.name(Plan.FREE))
        assertEquals("3 × 3 crossword", PlanWords.title(UsedPuzzle("g", null, PlanMade.mask)))
    }

    // MARK: Squares

    private fun squares(count: Int, left: Int, made: Int?): List<PlanSquare>? =
        PlanSquare.of(PlanMade.usage(count = count, left = left, puzzles = made?.let(PlanMade::puzzles)).limits.single())

    private fun List<PlanSquare>?.games() = this?.map { (it as? PlanSquare.Made)?.puzzle?.gameId }

    @Test
    fun `a square for each, made then used then open`() {
        val some = squares(5, left = 2, made = 2)
        assertEquals(listOf("g0", "g1", null, null, null), some.games())
        assertEquals(listOf(PlanSquare.Used, PlanSquare.Open, PlanSquare.Open), some?.drop(2))
        assertEquals(listOf(PlanSquare.Open, PlanSquare.Open), squares(2, left = 2, made = 0))
        assertEquals(listOf(PlanSquare.Used, PlanSquare.Used), squares(2, left = 0, made = 0))
    }

    /** An account that nobody counted for a while can have more puzzles than places. */
    @Test
    fun `more puzzles than places shows the latest`() {
        assertEquals(listOf("g2", "g3"), squares(2, left = 0, made = 4).games())
    }

    @Test
    fun `over ten, or a thing that makes no puzzles, is a bar`() {
        assertEquals(10, squares(10, left = 9, made = 0)?.size)
        assertNull(squares(11, left = 9, made = 0))
        assertNull(squares(5, left = 3, made = null))
    }

    // MARK: Where the card stands

    @Test
    fun `the card stands on a list and nowhere else`() {
        for ((screen, stands) in listOf(
            CrewsScreen.Home to true,
            CrewsScreen.Elsewhere(CrewsScreen.PUZZLES, covered = false) to true,
            // A sheet is over the page.
            CrewsScreen.Elsewhere(CrewsScreen.PUZZLES, covered = true) to false,
            CrewsScreen.Elsewhere("rooms", covered = true) to false,
            // A board, asking, the wait and a crew's page.
            CrewsScreen.Room("g1") to false,
            CrewsScreen.Elsewhere("slop", covered = false) to false,
            CrewsScreen.Elsewhere("crew c1", covered = false) to false,
        )) {
            assertEquals(stands, PlanCardPlace.stands(screen, PlanCardPlace.Invitations.CLEAR), "$screen")
            assertFalse(PlanCardPlace.stands(screen, PlanCardPlace.Invitations.WAITING), "an invitation goes first")
            assertFalse(PlanCardPlace.stands(screen, PlanCardPlace.Invitations.UNREAD), "there may be one")
        }
    }
}
