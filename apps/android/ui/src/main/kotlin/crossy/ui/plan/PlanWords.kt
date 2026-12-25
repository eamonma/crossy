// What the screens say of a plan (copy/plan.yaml): what is in it, how many are left and when the count
// resets, by the person's own clock. The twin of apps/web/src/plan/say.ts and iOS PlanWords. Pure.

package crossy.ui.plan

import android.text.format.DateFormat
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import crossy.protocol.LimitName
import crossy.protocol.LimitUsage
import crossy.protocol.Plan
import crossy.protocol.UsedPuzzle
import crossy.protocol.WireTime
import crossy.ui.copy.Copy
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The person's own clock: where they are, their language, and whether the phone says 4 PM or 16:00. */
internal data class PersonClock(val zone: ZoneId, val locale: Locale, val is24Hour: Boolean) {
    fun at(milliseconds: Long): ZonedDateTime = Instant.ofEpochMilli(milliseconds).atZone(zone)
    fun time(at: ZonedDateTime): String = say(at, if (is24Hour) "Hm" else "hm", if (is24Hour) "HH:mm" else "h:mm a")
    fun day(at: ZonedDateTime): String = say(at, "MMMMd", "MMMM d")

    /** The pattern this language writes [skeleton] in. [plain] stands where Android is not there to ask. */
    private fun say(at: ZonedDateTime, skeleton: String, plain: String): String {
        val pattern = runCatching { DateFormat.getBestDateTimePattern(locale, skeleton) }.getOrNull() ?: plain
        return DateTimeFormatter.ofPattern(pattern, locale).format(at)
    }
}

/** A moment something will be true from, by the person's own clock: today and tomorrow with a time of day, or
 *  a day after them with its date. */
internal sealed interface ComingMoment {
    data class Today(val time: String) : ComingMoment
    data class Tomorrow(val time: String) : ComingMoment
    data class Later(val date: String) : ComingMoment

    companion object {
        /** To the minute after, so at that minute it is true. Null for a time that has passed, or is none. */
        fun of(iso: String?, now: Long, clock: PersonClock): ComingMoment? {
            val ms = iso?.let(WireTime::milliseconds)?.takeIf { it > now } ?: return null
            val at = clock.at((ms + 59_999) / 60_000 * 60_000)
            val today = clock.at(now).toLocalDate()
            return when (at.toLocalDate()) {
                today -> Today(clock.time(at))
                today.plusDays(1) -> Tomorrow(clock.time(at))
                else -> Later(clock.day(at))
            }
        }
    }
}

@Composable
internal fun personClock(): PersonClock =
    PersonClock(ZoneId.systemDefault(), Locale.getDefault(), DateFormat.is24HourFormat(LocalContext.current))

internal object PlanWords {
    fun name(plan: Plan): String = when (plan) {
        Plan.FREE -> Copy.plan.name.free
        Plan.DELUXE -> Copy.plan.name.deluxe
    }

    /** What is counted. */
    fun thing(limit: LimitName): String = when (limit) {
        LimitName.SLOP_PUZZLES -> Copy.plan.slopPuzzles.name
    }

    fun left(limit: LimitUsage): String = if (limit.left == 0) Copy.plan.noneLeft else Copy.plan.left(count = limit.left)

    /** "5 a day" */
    fun every(limit: LimitUsage): String = per("${limit.count}", limit.hours)

    /** "5 Slop puzzles a day" */
    fun has(limit: LimitUsage): String = when (limit.name) {
        LimitName.SLOP_PUZZLES -> per(Copy.plan.slopPuzzles.count(count = limit.count), limit.hours)
    }

    private fun per(what: String, hours: Int): String = when (hours) {
        24 -> Copy.plan.per.day(what = what)
        30 * 24 -> Copy.plan.per.month(what = what)
        else -> Copy.plan.per.hours(what = what, hours = hours)
    }

    /** "Resets tomorrow at 10:10 AM", or null with nothing used, or for a time that has passed. */
    fun reset(resetsAt: String?, now: Long, clock: PersonClock): String? = when (val coming = ComingMoment.of(resetsAt, now, clock)) {
        is ComingMoment.Today -> Copy.plan.resets.at(time = coming.time)
        is ComingMoment.Tomorrow -> Copy.plan.resets.tomorrow(time = coming.time)
        is ComingMoment.Later -> Copy.plan.resets.on(date = coming.date)
        null -> null
    }

    /** Under how many are left: what the plan has, and when the count resets. */
    fun line(limit: LimitUsage, now: Long, clock: PersonClock): String {
        val reset = reset(limit.resetsAt, now, clock) ?: return every(limit)
        return "${sentence(every(limit))} ${sentence(reset)}"
    }

    /** A time can end in a full stop of its own: 10:10 a.m. */
    fun sentence(words: String): String = if (words.endsWith(".")) words else "$words."

    /** A puzzle with no title is called by its size, as in the library. */
    fun title(puzzle: UsedPuzzle): String =
        puzzle.title ?: Copy.puzzles.untitled(cols = puzzle.mask.first().length, rows = puzzle.mask.size)
}

/** One of a plan's places for a puzzle. */
internal sealed interface PlanSquare {
    data class Made(val puzzle: UsedPuzzle) : PlanSquare

    /** Used, and there is no puzzle: one that was stopped, or is being made. */
    data object Used : PlanSquare
    data object Open : PlanSquare

    companion object {
        /** With more than this in a window squares are too many to take in, and a bar says as much. */
        private const val MOST = 10

        /** A square for each, or null for a bar. */
        fun of(limit: LimitUsage): List<PlanSquare>? {
            val puzzles = limit.puzzles?.takeIf { limit.count <= MOST } ?: return null
            // An account that nobody counted for a while can have more puzzles than places.
            val made = puzzles.takeLast(limit.count).map(::Made)
            val used = maxOf(0, limit.count - limit.left - made.size)
            val open = maxOf(0, limit.count - made.size - used)
            return made + List(used) { Used } + List(open) { Open }
        }
    }
}
