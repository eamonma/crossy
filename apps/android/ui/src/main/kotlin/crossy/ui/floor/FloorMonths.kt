// The months a crew's puzzles were solved in, by the phone's own calendar and time zone, and what each is called. A month
// is told by the day it began, counted from any, so that later ones are larger, whatever months that calendar has. The
// twin of iOS FloorMonths. Pure.

package crossy.ui.floor

import android.icu.text.DateFormat
import android.icu.util.Calendar
import crossy.protocol.WireTime
import java.util.Date
import java.util.Locale

internal object FloorMonths {
    /** The month a puzzle was solved in. Null for a day that cannot be read. [calendar] is left at that time. */
    fun month(iso: String, calendar: Calendar): Int? {
        calendar.timeInMillis = WireTime.milliseconds(iso) ?: return null
        return calendar.get(Calendar.JULIAN_DAY) - calendar.get(Calendar.DAY_OF_MONTH) + 1
    }

    /** "October", and with its year once that is over. */
    fun name(month: Int, now: Long = System.currentTimeMillis(), calendar: Calendar = Calendar.getInstance(), locale: Locale = Locale.getDefault()): String {
        fun year() = calendar.get(Calendar.JULIAN_DAY) - calendar.get(Calendar.DAY_OF_YEAR)
        calendar.timeInMillis = now
        val thisYear = year()
        calendar.clear()
        calendar.set(Calendar.JULIAN_DAY, month)
        val date = Date(calendar.timeInMillis)
        val parts = if (year() == thisYear) DateFormat.MONTH else DateFormat.YEAR_MONTH
        return DateFormat.getPatternInstance(calendar, parts, locale).format(date)
    }

    /** Each of them once, the first first. */
    fun all(months: List<Int?>): List<Int> = months.filterNotNull().distinct().sorted()
}
