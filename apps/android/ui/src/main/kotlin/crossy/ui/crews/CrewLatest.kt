// The puzzles a crew solved last, for the row on its page: the page's own list has the first of them at once, and the
// floor's answer has their colours and goes on past that list's end. The twin of iOS CrewLatest, and of latest.ts and
// nights.ts in apps/web/src/crews/latest. Pure.

package crossy.ui.crews

import android.icu.text.DateFormat
import android.icu.util.Calendar
import crossy.protocol.CrewGames
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.CrewSolve
import crossy.protocol.CrewTile
import crossy.protocol.WireTime
import crossy.ui.copy.Copy
import java.util.Date
import java.util.Locale

internal data class CrewLatest(
    val face: CrewPuzzleFace,
    val solve: CrewSolve,
    val completedAt: String,
    /** The reader has a seat in its room. */
    val open: Boolean,
    /** Its colours. Null until they have come. */
    val tile: CrewTile?,
) {
    val id: String get() = face.gameId

    companion object {
        const val MOST = 16

        /** By the day solved, and by id between two at one moment, as the server orders them. What a crew has is as its page
         *  says, which is read again the most often: a puzzle its list would hold and does not was taken out. */
        fun of(page: CrewGames, tiles: Collection<CrewTile>): List<CrewLatest> {
            val colours = tiles.associateBy { it.face.gameId }
            val listed = page.games.map { it.face.gameId }.toSet()
            val ends = if (page.nextBefore == null) Long.MIN_VALUE else page.games.lastOrNull()?.let { solvedAt(it.completedAt) } ?: Long.MIN_VALUE
            val all = page.games.map { CrewLatest(it.face, it.solve, it.completedAt, it.open, colours[it.face.gameId]) } +
                tiles.filter { it.face.gameId !in listed && solvedAt(it.completedAt) <= ends }.map { CrewLatest(it.face, it.solve, it.completedAt, it.open, it) }
            return all.sortedWith(compareByDescending<CrewLatest> { solvedAt(it.completedAt) }.thenByDescending { it.id }).take(MOST)
        }
        private fun solvedAt(iso: String): Long = WireTime.milliseconds(iso) ?: Long.MIN_VALUE
    }
}

/** An evening is from five, and goes on until four in the morning. */
private const val EVENING_FROM = 17
private const val EVENING_UNTIL = 4

/** Which night a puzzle was solved, in as few words as say it. One finished at half past midnight is last night's and not
 *  today's. [calendar] is the phone's own, and is left at another time. */
internal fun CrewWords.night(iso: String, now: Long, calendar: Calendar = Calendar.getInstance(), locale: Locale = Locale.getDefault()): String {
    val words = Copy.crews.page.together.night
    val solved = WireTime.milliseconds(iso) ?: return ""
    fun <T> on(ms: Long, read: Calendar.() -> T): T = calendar.run {
        timeInMillis = ms
        read()
    }
    /** Days are counted from any, the same in every calendar, and a month is told by the day it began. */
    val day: Calendar.() -> Int = { get(Calendar.JULIAN_DAY) }
    val month: Calendar.() -> Int = { get(Calendar.JULIAN_DAY) - get(Calendar.DAY_OF_MONTH) }
    val year: Calendar.() -> Int = { get(Calendar.JULIAN_DAY) - get(Calendar.DAY_OF_YEAR) }

    val ends = EVENING_UNTIL * 3_600_000L
    val night = solved - ends
    val today = now - ends
    val hour = on(solved) { get(Calendar.HOUR_OF_DAY) }
    val isLate = hour >= EVENING_FROM || hour < EVENING_UNTIL
    val ago = on(today, day) - on(night, day)
    fun said(parts: String): String = DateFormat.getPatternInstance(calendar, parts, locale).format(Date(night))
    return when {
        ago <= 0 -> if (isLate) words.tonight else words.today
        ago == 1 -> if (isLate) words.last else words.yesterday
        ago < 7 -> said("EEEE")
        on(night, year) != on(today, year) -> said("yMMMd")
        on(night, month) != on(today, month) -> said("MMMMd")
        else -> words.month(weekday = said("EEE"), day = on(night) { get(Calendar.DAY_OF_MONTH) })
    }
}
