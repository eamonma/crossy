// How a crew, its people and its invitations are said. The server sends names and never a sentence
// (PROTOCOL.md section 12d, "Names"); which names are said is :crews' (vectors/crews/names.json), and the
// words round them are copy/crews.yaml. The twin of apps/web/src/crews/words.ts and iOS CrewWords. Pure.

package crossy.ui.crews

import crossy.crews.CrewTitle
import crossy.crews.NamedPerson
import crossy.crews.crewTitle
import crossy.protocol.APIErrorCode
import crossy.protocol.Crew
import crossy.protocol.CrewBrief
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewMaking
import crossy.protocol.CrewNotice
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.CrewSolve
import crossy.protocol.DisplayName
import crossy.protocol.EndedInvitation
import crossy.protocol.Invitation
import crossy.protocol.WireTime
import crossy.ui.CopyLists
import crossy.ui.copy.Copy
import crossy.ui.slop.SlopWords
import crossy.ui.slop.geometry
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToLong

/** A heading, and a line under it where there is one to say. */
data class CrewSaid(val title: String, val line: String?) {
    /** Both, for a screen reader. */
    val spoken: String get() = line?.let { "$title. $it" } ?: title

    companion object {
        fun of(title: String, vararg parts: String?): CrewSaid =
            CrewSaid(title, parts.filterNotNull().takeIf { it.isNotEmpty() }?.joinToString(" "))
    }
}

val CrewPerson.named: NamedPerson get() = NamedPerson(userId, name)

object CrewWords {
    // MARK: Names

    /** A crew's name, or its people's, for one reader. [you] is null for someone looking in by the link. */
    fun name(name: String?, people: List<NamedPerson>, you: String?): String =
        when (val title = crewTitle(name, people, you)) {
            is CrewTitle.Named -> title.name
            is CrewTitle.People -> {
                val counted = if (title.more > 0) listOf(Copy.crews.more(count = title.more)) else emptyList()
                if (title.names.isEmpty()) Copy.crews.new
                else CopyLists.names(title.names.map { it ?: Copy.common.someone } + counted)
            }
        }

    fun name(crew: CrewBrief, you: String?): String = name(crew.name, crew.people.map { it.named }, you)

    /** What each person is called: by their name, whole. */
    fun called(people: List<NamedPerson>): Map<String, String> {
        val called = LinkedHashMap<String, String>()
        for (person in people) called.putIfAbsent(person.userId, whole(person.name))
        return called
    }

    fun calledInCrew(people: List<CrewPerson>): Map<String, String> = called(people.map { it.named })

    fun whole(name: String?): String = DisplayName.whole(name) ?: Copy.common.someone

    /** These people in a sentence, counted past [max]. The reader comes first, as "You". */
    fun people(ids: List<String>, called: Map<String, String>, you: String? = null, max: Int = 5): String {
        val others = ids.filter { it != you }.map { called[it] ?: Copy.common.someone }
        val names = if (you != null && you in ids) listOf(Copy.crews.you) + others else others
        return CopyLists.names(
            if (names.size > max) names.take(max - 1) + Copy.crews.more(count = names.size - max + 1) else names,
        )
    }

    // MARK: Puzzles and time

    /** A puzzle's name, or its size where it has none. */
    fun puzzle(face: CrewPuzzleFace): String = puzzle(face.title, cols = face.cols, rows = face.rows)

    fun puzzle(title: String?, cols: Int, rows: Int): String =
        title?.trim()?.takeIf { it.isNotEmpty() } ?: Copy.common.untitledRoom(cols = cols, rows = rows)

    /** How long a puzzle took, inside a sentence: "41 minutes", "1 hour 12 minutes". */
    fun time(seconds: Double): String {
        val all = (seconds / 60).roundToLong().toInt()
        if (all < 1) return Copy.crews.time.underMinute
        val minutes = Copy.crews.time.minutes(count = all % 60)
        if (all < 60) return minutes
        val hours = Copy.crews.time.hours(count = all / 60)
        return if (all % 60 == 0) hours else Copy.crews.time.hoursMinutes(hours = hours, minutes = minutes)
    }

    /** The same time where there is hardly room for it: "1 hr 12 min". */
    fun briefTime(seconds: Double): String {
        val all = (seconds / 60).roundToLong().toInt()
        val brief = Copy.crews.time.brief
        if (all < 1) return brief.underMinute
        val minutes = brief.minutes(count = all % 60)
        if (all < 60) return minutes
        val hours = brief.hours(count = all / 60)
        return if (all % 60 == 0) hours else Copy.crews.time.hoursMinutes(hours = hours, minutes = minutes)
    }

    /** How long ago, inside a sentence: "2 days ago". The web's `relativeTime`. [now] is milliseconds. */
    fun ago(iso: String, now: Long): String {
        val then = WireTime.milliseconds(iso) ?: return ""
        val ago = Copy.common.time.ago
        fun over(n: Long, by: Int): Long = (n.toDouble() / by).roundToLong()
        val seconds = ((now - then) / 1000.0).roundToLong()
        if (seconds < 45) return ago.justNow
        val minutes = over(seconds, 60)
        if (minutes < 60) return ago.minutes(minutes = minutes.toInt())
        val hours = over(minutes, 60)
        if (hours < 24) return ago.hours(hours = hours.toInt())
        val days = over(hours, 24)
        if (days < 7) return ago.days(days = days.toInt())
        val weeks = over(days, 7)
        if (weeks < 5) return ago.weeks(weeks = weeks.toInt())
        val months = over(days, 30)
        if (months < 12) return ago.months(months = months.toInt())
        return ago.years(years = over(days, 365).toInt())
    }

    /** A day as "January 21", where the reader is. */
    fun day(iso: String): String {
        val at = WireTime.milliseconds(iso) ?: return ""
        val locale = Locale.getDefault()
        val pattern = runCatching { android.text.format.DateFormat.getBestDateTimePattern(locale, "MMMMd") }.getOrNull()
        return DateTimeFormatter.ofPattern(pattern ?: "MMMM d", locale).format(Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()))
    }

    // MARK: A crew on Rooms

    /** What stands under a crew's name: what is being made, which takes minutes, before what is being solved,
     *  which can take days; then the reader's own switch, then how long ago the last puzzle was. */
    fun line(crew: Crew, you: String, now: Long): String {
        crew.making.firstOrNull()?.let { return say(it, crew, you).title }
        crew.on.firstOrNull()?.let { return Copy.crews.card.on(title = puzzle(it.face)) }
        return when (crew.you.invitations) {
            CrewInvitations.Muted -> Copy.crews.card.muted
            CrewInvitations.Quiet -> Copy.crews.card.quiet
            CrewInvitations.On, is CrewInvitations.Other ->
                crew.lastSolvedAt?.let { Copy.crews.card.lastSolved(ago = ago(it, now)) } ?: Copy.crews.card.none
        }
    }

    /** The most people a crew can have with a name beside each chair. */
    const val NAMED_CHAIRS = 7

    /** The line under a crew's name on its page, and null where the picture has said everything: who is
     *  solving what, that the reader is alone, or who has been asked, where the chairs have no names. */
    fun pageLine(crew: Crew, you: String, chairsAreNamed: Boolean): String? {
        val called = calledInCrew(crew.people)
        crew.on.firstOrNull()?.let { on ->
            val here = on.here.orEmpty().filter { it != you }
            val title = puzzle(on.face)
            return if (here.isEmpty()) Copy.crews.page.on(title = title)
            else Copy.crews.page.here(names = people(here, called), count = here.size, title = title)
        }
        if (crew.people.size < 2) return Copy.crews.page.alone
        val asked = crew.people.filter { it.asked }.map { it.userId }
        if (asked.isEmpty() || chairsAreNamed) return null
        return Copy.crews.page.asked(names = people(asked, called), count = asked.size)
    }

    // MARK: Invitations

    private fun others(crew: CrewBrief, vararg not: String?): List<String> =
        crew.people.filter { !it.asked && it.userId !in not }.map { it.userId }

    /** An invitation still to be answered, whether it waits or was put off. */
    fun say(invitation: Invitation, you: String): CrewSaid {
        val said = Copy.crews.invitation
        val crew = invitation.crew
        val called = calledInCrew(crew.people)
        val by = asker(invitation, called)
        val subject = invitation.subject
        if (subject is Invitation.Puzzle) {
            val title = puzzle(subject.face)
            val here = subject.here.orEmpty().filter { it != you }
            return CrewSaid.of(
                by?.let { said.started(name = it, title = title) } ?: said.isOn(title = title),
                whose(invitation, you),
                // Nobody there, and not known, are both left unsaid.
                if (here.isEmpty()) null else said.here(names = people(here, called), count = here.size),
                subject.filled?.let { said.filled(part = it.wire) },
            )
        }
        if (subject is Invitation.Wait) {
            val here = subject.here.filter { it != you }
            return CrewSaid.of(
                said.making(name = by ?: Copy.common.someone), whose(invitation, you), subject.words?.let(::about),
                if (here.isEmpty()) null else Copy.slop.link.waiting(names = people(here, called), count = here.size),
            )
        }
        val rest = others(crew, you, invitation.askedBy?.userId)
        val with = if (rest.isEmpty()) null else said.with(names = people(rest, called))
        if (by == null || invitation.askedBy?.inCrew != true) {
            return CrewSaid.of(
                crew.name?.let { said.chairKept(crew = it) } ?: said.chairKeptUnnamed,
                by?.let { said.askerLeft(name = it) },
                with,
            )
        }
        return CrewSaid.of(
            crew.name?.let { said.asked(name = by, crew = it) } ?: said.askedUnnamed(name = by), with, said.reach,
        )
    }

    /** What was typed for a puzzle being made, once this reader may read the words. */
    private fun about(words: String): String = Copy.crews.invitation.about(words = SlopWords.typeset(words))

    /** A puzzle being made, on the crew's page: who is making the puzzle, and what it will be. */
    fun say(making: CrewMaking, crew: Crew, you: String): CrewSaid = CrewSaid.of(
        if (making.askedBy == you) Copy.crews.page.youMake
        else Copy.crews.invitation.making(name = calledInCrew(crew.people)[making.askedBy] ?: Copy.common.someone),
        Copy.crews.page.kind(size = geometry(making.size), level = SlopWords.level(making.level)), making.words?.let(::about),
    )

    private fun asker(invitation: Invitation, called: Map<String, String>): String? =
        invitation.askedBy?.let { called[it.userId] ?: whole(it.name) }

    /** Whose puzzle an invitation is for: "For Sunday crew.", or "With Theo and Priya." where nobody has
     *  named the crew. */
    private fun whose(invitation: Invitation, you: String): String? {
        val crew = invitation.crew
        crew.name?.let { return Copy.crews.invitation.forCrew(crew = it) }
        val rest = others(crew, you)
        return if (rest.isEmpty()) null else Copy.crews.invitation.with(names = people(rest, calledInCrew(crew.people)))
    }

    /** An invitation with nothing left to join. INV-6: who and how long, and nothing of the board. */
    fun say(ended: EndedInvitation): CrewSaid {
        val over = Copy.crews.over
        val crew = ended.invitation.crew
        val called = calledInCrew(crew.people)
        val title = (ended.invitation.subject as? Invitation.Puzzle)?.let { puzzle(it.face) }.orEmpty()
        return when (val end = ended.end) {
            EndedInvitation.End.CrewGone -> CrewSaid(crew.name?.let { over.gone(crew = it) } ?: over.goneUnnamed, over.goneBody)
            is EndedInvitation.End.Closed ->
                CrewSaid(over.closed(title = title), end.by?.let { called[it] }?.let { over.closedBy(name = it) } ?: over.closedByNobody)
            is EndedInvitation.End.Solved -> {
                val names = solvers(end.solve, called)
                val line = when (val seconds = end.solve.seconds) {
                    null -> over.solvedByUntimed(names = names)
                    else -> over.solvedBy(names = names, time = time(seconds))
                }
                CrewSaid(over.solved(title = title), line.takeIf { names.isNotEmpty() })
            }
        }
    }

    /** Who solved a puzzle: the crew's people who were there, and how many others. */
    fun solvers(solve: CrewSolve, called: Map<String, String>): String {
        val others = if (solve.others > 0) listOf(Copy.crews.page.together.others(count = solve.others)) else emptyList()
        return CopyLists.names(solve.by.map { called[it] ?: Copy.common.someone } + others)
    }

    /** The line that opens what the reader said Not now to. */
    fun passed(rows: List<Invitation>): String {
        val only = rows.singleOrNull() ?: return Copy.crews.passed.many(count = rows.size)
        (only.subject as? Invitation.Puzzle)?.let { return Copy.crews.passed.puzzle(title = puzzle(it.face)) }
        if (only.subject is Invitation.Wait) {
            return Copy.crews.passed.making(name = asker(only, calledInCrew(only.crew.people)) ?: Copy.common.someone)
        }
        return only.crew.name?.let { Copy.crews.passed.crew(crew = it) } ?: Copy.crews.passed.crewUnnamed
    }

    /** Until when an invitation the reader said Not now to can still be joined. */
    fun kept(until: String?): String =
        until?.let { Copy.crews.invitation.keptUntil(date = day(it)) } ?: Copy.crews.invitation.untilSolved

    fun say(notice: CrewNotice, you: String): CrewSaid = when (notice) {
        is CrewNotice.Quiet -> CrewSaid(Copy.crews.quiet.title(crew = name(notice.crew, you)), Copy.crews.quiet.body)
        is CrewNotice.Removed ->
            CrewSaid(notice.crew.name?.let { Copy.crews.removed.title(crew = it) } ?: Copy.crews.removed.titleUnnamed, null)
    }

    // MARK: What went wrong

    /** Why something came to nothing, where the screen has no better words of its own. */
    fun whyNot(failure: CrewsFailure): String {
        val error = Copy.crews.error
        return when (val why = failure.why) {
            CrewsFailure.Why.Offline -> Copy.common.errors.network
            CrewsFailure.Why.Busy -> Copy.common.errors.rateLimited
            CrewsFailure.Why.SignedOut -> Copy.common.errors.unauthorized
            CrewsFailure.Why.NotOpen -> error.notYet
            CrewsFailure.Why.Unknown -> Copy.common.errors.unknown
            is CrewsFailure.Why.Code -> when (why.code) {
                APIErrorCode.DENIED -> Copy.crews.link.denied.title
                APIErrorCode.CREW_NOT_FOUND -> Copy.crews.page.missing.title
                APIErrorCode.CREW_LINK_NOT_FOUND -> Copy.crews.link.notFound.title
                APIErrorCode.CREW_LINK_REPLACED -> Copy.crews.link.replaced.title
                APIErrorCode.CREW_KEPT -> Copy.crews.finish.name.kept
                APIErrorCode.CREW_LIMIT -> error.limit
                APIErrorCode.CREW_FULL -> error.full
                APIErrorCode.NAME_TOO_LONG -> error.nameTooLong
                APIErrorCode.NAME_INVALID -> error.nameInvalid
                APIErrorCode.INVITATION_NOT_FOUND -> error.withdrawn
                APIErrorCode.FULL_ACCOUNT_REQUIRED -> Copy.crews.link.needsAccountGuest
                APIErrorCode.GAME_ENDED -> if (failure.how == "closed") error.puzzleClosed else error.puzzleSolved
                APIErrorCode.SLOP_NOT_FOUND -> error.neverMade
                APIErrorCode.SLOP_OVER -> when (failure.how) {
                    "solved" -> error.puzzleSolved
                    "closed" -> error.puzzleClosed
                    else -> error.neverMade
                }
                APIErrorCode.INVITATION_ENDED -> when (failure.how) {
                    "solved" -> error.puzzleSolved
                    "closed" -> error.puzzleClosed
                    "neverMade" -> error.neverMade
                    "crewGone" -> error.gone
                    else -> error.withdrawn
                }
                else -> Copy.common.errors.unknown
            }
        }
    }

    /** Why a game did not start. */
    fun whyNotStarted(failure: CrewsFailure, forCrew: Boolean): String = when {
        failure.why == CrewsFailure.Why.Busy && forCrew -> Copy.crews.newGame.tooMany
        failure.why == CrewsFailure.Why.SignedOut -> Copy.create.error.unauthorized
        failure.why == CrewsFailure.Why.Unknown -> Copy.create.error.unknown
        failure.has(APIErrorCode.CREW_KEPT) -> Copy.crews.newGame.keptFirst
        failure.has(APIErrorCode.PUZZLE_NOT_FOUND) -> Copy.create.error.puzzleNotFound
        failure.has(APIErrorCode.FULL_ACCOUNT_REQUIRED) -> Copy.create.error.fullAccountRequired
        else -> whyNot(failure)
    }
}
