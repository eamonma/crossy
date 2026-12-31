package crossy.ui.floor

import android.icu.util.Calendar
import android.icu.util.GregorianCalendar
import android.icu.util.HebrewCalendar
import android.icu.util.TimeZone
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The month each puzzle of a crew belongs to: the one it was solved in, where the reader is. The twin of iOS
 *  FloorMonthsTests. Android's own calendars are only Robolectric's to have here. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class FloorMonthsTests {
    private val york: Calendar = GregorianCalendar(TimeZone.getTimeZone("America/New_York"), Locale.UK)
    private val tokyo: Calendar = GregorianCalendar(TimeZone.getTimeZone("Asia/Tokyo"), Locale.UK)
    private val now = 1_798_650_000_000L

    @Test
    fun aPuzzleIsOfTheMonthItWasWhereTheReaderIs() {
        val evening = "2026-10-31T20:30:00.000Z"
        val october = FloorMonths.month("2026-10-04T12:00:00.000Z", york)
        assertEquals(october, FloorMonths.month(evening, york))
        assertNotEquals(FloorMonths.month(evening, tokyo), FloorMonths.month("2026-10-04T12:00:00.000Z", tokyo))
        assertNull(FloorMonths.month("soon", york))
    }

    @Test
    fun aMonthHasItsYearOnceThatIsOver() {
        val this_ = FloorMonths.month("2026-10-04T12:00:00.000Z", york)!!
        val last = FloorMonths.month("2025-10-04T12:00:00.000Z", york)!!
        assertTrue(last < this_)
        assertEquals("October", FloorMonths.name(this_, now, york, Locale.UK))
        assertEquals("October 2025", FloorMonths.name(last, now, york, Locale.UK))
        // By itself a month has another form in some languages than beside a day.
        assertEquals("октябрь", FloorMonths.name(this_, now, york, Locale.forLanguageTag("ru")))
    }

    @Test
    fun aCalendarWithOtherMonthsHasItsOwn() {
        val hebrew = HebrewCalendar(TimeZone.getTimeZone("Asia/Jerusalem"))
        // Rosh Hashanah of 5787 began on the evening of 11 September 2026.
        val tishri = FloorMonths.month("2026-09-14T12:00:00.000Z", hebrew)!!
        assertNotEquals(FloorMonths.month("2026-09-10T12:00:00.000Z", hebrew), tishri)
        assertEquals("Tishri", FloorMonths.name(tishri, now, hebrew, Locale.UK))
    }

    @Test
    fun oneAfterAnother_forWhoeverHasNoHandOnIt() {
        assertEquals(listOf(10, 20, 30), FloorMonths.all(listOf(30, null, 10, 20, 20)))
        assertEquals(emptyList<Int>(), FloorMonths.all(listOf(null)))
    }

    /** Laid among the last, and solved long before them. */
    @Test
    fun onAFloor_theOneThatJoinedLateIsOfItsOwnMonth() {
        val answer = FloorFixture.answer(200)
        val laid = FloorLaid.of(answer.stones, answer.tiles, calendar = Calendar.getInstance())
        assertEquals(200, laid.months.size)
        val months = laid.months.filterNotNull()
        assertEquals("they are counted in the order they were solved", months.sorted(), months)
        assertTrue(months.distinct().size > 8)
        assertEquals(FloorMonths.month(answer.tiles.getValue(61).completedAt, Calendar.getInstance()), laid.months[60])
        val few = FloorFixture.answer(3)
        assertEquals(1, FloorLaid.of(few.stones, few.tiles.filterKeys { it == 3 }, calendar = Calendar.getInstance()).months.filterNotNull().size)
    }
}
