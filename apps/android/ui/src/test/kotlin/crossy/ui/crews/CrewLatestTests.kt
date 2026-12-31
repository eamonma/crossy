package crossy.ui.crews

import android.icu.util.Calendar
import android.icu.util.GregorianCalendar
import android.icu.util.TimeZone
import crossy.floor.V3
import crossy.protocol.CrewGames
import crossy.protocol.CrewPuzzleSolved
import crossy.protocol.CrewSolve
import crossy.protocol.CrewTile
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.floor.FloorPuzzle
import java.time.Instant
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The last puzzles a crew solved, on its page: which they are and in what order, and what is said of when. The twin of
 *  iOS CrewLatestTests, and of latest.test.ts and nights.test.ts in apps/web/src/crews/latest. The nights go by Android's
 *  own calendars, which only Robolectric has. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class CrewLatestTests {
    @Before
    fun setUp() = EnglishCopy.install()

    // Which they are

    private fun at(day: Int) = "2026-11-%02dT20:00:00.000Z".format(day)
    private fun game(id: String, day: Int) = CrewPuzzleSolved(Sample.face(id), CrewSolve(60.0, listOf("maya"), others = 0), at(day), open = true)
    private fun tile(id: String, day: Int, number: Int = 1) = CrewTile(
        number, CrewTile.Place(0, 12), Sample.face(id), CrewSolve(60.0, listOf("maya"), others = 0), at(day), open = true,
        people = listOf(CrewTile.Painter("maya", 3)), squares = listOf(0, 0, null, 0, 0, 0, null, 0, 0), order = listOf(0, 1, 3, 4, 5, 7, 8), lead = null,
    )
    private fun ids(page: CrewGames, tiles: List<CrewTile>) = CrewLatest.of(page, tiles).map { it.id }

    @Test
    fun theyGoByTheDaySolved_soAnOldOneAddedLateIsNotTheNewest() {
        val page = CrewGames(listOf(game("old", 1), game("b", 9), game("a", 8)), nextBefore = null)
        assertEquals(listOf("b", "a", "old"), ids(page, listOf(tile("old", 1, number = 3), tile("b", 9, number = 2), tile("a", 8))))
    }

    @Test
    fun theyAreThereFromThePagesOwnList_andHaveTheirColoursOnceThoseHaveCome() {
        val page = CrewGames(listOf(game("b", 9), game("a", 8)), nextBefore = null)
        assertEquals(listOf(null, null), CrewLatest.of(page, emptyList()).map { it.tile })
        assertEquals(listOf(tile("b", 9), null), CrewLatest.of(page, listOf(tile("b", 9))).map { it.tile })
    }

    @Test
    fun theyGoOnPastThePagesTen_toSixteen() {
        val all = (30 downTo 1).map { "g$it" to it }
        val page = CrewGames(all.take(10).map { (id, day) -> game(id, day) }, nextBefore = at(21))
        assertEquals(all.take(16).map { it.first }, ids(page, all.map { (id, day) -> tile(id, day) }))
    }

    @Test
    fun oneTakenOutIsGoneAsSoonAsTheListSaysSo_andOneSolvedSinceIsThereBeforeItsColours() {
        val tiles = listOf(tile("c", 9), tile("b", 8), tile("a", 7))
        assertEquals(listOf("d", "c", "a"), ids(CrewGames(listOf(game("d", 12), game("c", 9), game("a", 7)), nextBefore = null), tiles))
        // Past what the page has read nothing is known to be gone.
        assertEquals(listOf("d", "c", "b", "a"), ids(CrewGames(listOf(game("d", 12), game("c", 9)), nextBefore = at(9)), tiles))
    }

    @Test
    fun twoSolvedAtOneMomentKeepOneOrder() {
        val page = listOf(game("b", 9), game("a", 9))
        for (games in listOf(page, page.reversed())) assertEquals(listOf("b", "a"), ids(CrewGames(games, nextBefore = null), emptyList()))
    }

    // The night

    private val calendar: Calendar get() = GregorianCalendar(TimeZone.getTimeZone("America/New_York"), Locale.UK)
    private fun date(year: Int, month: Int, day: Int, hour: Int, minute: Int = 0): Long = calendar.run {
        clear()
        set(year, month - 1, day, hour, minute)
        timeInMillis
    }

    /** Wednesday, 30 December 2026, at nine in the morning where the reader is. */
    private val morning = date(2026, 12, 30, 9)
    private fun say(month: Int, day: Int, hour: Int = 21, minute: Int = 0, now: Long = morning, year: Int = 2026): String =
        CrewWords.night(Instant.ofEpochMilli(date(year, month, day, hour, minute)).toString(), now, calendar, Locale.UK)
    private val night = Copy.crews.page.together.night

    @Test
    fun itIsLastNightUntilFourInTheMorning_andYesterdayBeforeTheEvening() {
        assertEquals(night.last, say(12, 29))
        assertEquals(night.last, say(12, 30, 0, 40))
        assertEquals(night.yesterday, say(12, 29, 14))
        assertEquals(night.today, say(12, 30, 7))
    }

    @Test
    fun itIsStillTonightAfterMidnight() {
        assertEquals(night.tonight, say(12, 29, 22, now = date(2026, 12, 30, 1)))
        assertEquals(night.tonight, say(12, 29, 22, now = date(2026, 12, 29, 23)))
    }

    @Test
    fun itIsAWeekdayForAWeek_andThenTheDay_withTheMonthOnceThatIsOver() {
        assertEquals("Sunday", say(12, 27))
        assertEquals("Thursday", say(12, 24))
        assertEquals(night.month(weekday = "Wed", day = 23), say(12, 23))
        assertEquals(night.month(weekday = "Tue", day = 1), say(12, 1))
        assertEquals("22 October", say(10, 22))
    }

    @Test
    fun itHasItsYearOnceItIsAnotherYear_andNotInsideAWeek() {
        assertEquals("22 Dec 2026", say(12, 22, now = date(2027, 1, 20, 9)))
        assertEquals("Thursday", say(12, 31, now = date(2027, 1, 2, 9)))
    }

    @Test
    fun itIsTodayForAClockALittleBehindTheServers_andNothingForADayThatCannotBeRead() {
        assertEquals(night.today, say(12, 30, 9, 5))
        assertEquals("", CrewWords.night("soon", morning, calendar, Locale.UK))
    }

    // Its colours

    /** The same as the floor's own picture of a puzzle (FloorShaders.field): whoever solved all of it, all of it is theirs,
     *  and a black square lends no colour. */
    @Test
    fun aCoverIsInTheColoursOfWhoeverSolvedIt() {
        val people = listOf(V3(1f, 0f, 0f), V3(0f, 0f, 1f)) + List(11) { V3(0f, 1f, 0f) }
        fun field(cols: Int, vararg squares: Int) = FloorPuzzle.field(squares, cols, squares.size / cols, people, side = 12).toList().chunked(4)
        val one = field(3, 0, 255, 0, 0, 0, 0, 0, 255, 0)
        assertEquals(144, one.size)
        for ((red, green, blue, much) in one) {
            assertEquals(much, red, 1e-5f)
            assertEquals(0f, green + blue)
            assertTrue(much > 0.9f)
        }
        val two = field(4, 0, 0, 1, 1)
        assertTrue(two[0][0] > 0.8f)
        assertTrue(two[11][2] > 0.8f)
        assertTrue("nobody's square has nobody's colour", field(1, 254).all { point -> point.all { it == 0f } })
    }

    // The covers in a row

    /** A finger has room on each, and the last one in view is cut, which shows that there are more. */
    @Test
    fun onEveryPhoneTheRowIsSeenToGoOn() {
        for (wide in listOf(288f, 328f, 379f, 408f, 560f)) for (isLarge in listOf(false, true)) {
            val cover = CrewLatestRow.cover(wide, isLarge)
            val step = cover + CrewLatestRow.GAP
            val whole = ((wide - CrewLatestRow.EDGE) / step).toInt()
            assertTrue("$cover at $wide", cover >= 64)
            assertEquals(if (isLarge) 1 else maxOf(3, ((wide - 16) / 124).toInt()), whole)
            assertEquals("a third of the next", 0.36f, (wide - CrewLatestRow.EDGE - whole * step) / cover, 0.01f)
        }
    }
}
