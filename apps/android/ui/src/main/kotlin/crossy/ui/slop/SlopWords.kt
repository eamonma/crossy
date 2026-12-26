// What Slop's screens say. The server sends what is true and never a sentence; `WaitScreen` (:slop) gives a
// line's key, and here each key gets its words from copy/slop.yaml. The twin of apps/web/src/slop/say.ts. Pure.

package crossy.ui.slop

import crossy.protocol.APIErrorCode
import crossy.protocol.DisplayName
import crossy.protocol.SlopAsking
import crossy.protocol.SlopLevel
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopPerson
import crossy.protocol.SlopWait
import crossy.protocol.WireTime
import crossy.slop.AskedWords
import crossy.slop.SlopPattern
import crossy.slop.WaitScreen
import crossy.ui.CopyLists
import crossy.ui.copy.Copy
import crossy.ui.plan.ComingMoment
import crossy.ui.plan.PersonClock
import crossy.ui.plan.PlanWords
import kotlin.math.roundToInt

internal object SlopWords {
    /** Curly apostrophes, as the rest of the screen has. Only for showing what was typed. */
    fun typeset(words: String): String = words.replace('\'', '’')

    fun name(person: SlopPerson?): String = DisplayName.whole(person?.name) ?: Copy.common.someone

    fun host(wait: SlopWait): String = name(wait.people.firstOrNull { it.userId == wait.host })

    fun level(level: SlopLevel): String = when (level) {
        SlopLevel.EASY -> Copy.slop.ask.easy
        SlopLevel.MEDIUM -> Copy.slop.ask.medium
        SlopLevel.HARD -> Copy.slop.ask.hard
    }

    /** The line that says what is being done, or how it ended. [tryNumber] is the try on the board. */
    fun line(line: WaitScreen.Line, wait: SlopWait, yours: Boolean, tryNumber: Int?): String = when (line) {
        WaitScreen.Line.AHEAD -> Copy.slop.line.ahead(count = wait.ask.ahead)
        WaitScreen.Line.FINDING -> Copy.slop.line.finding
        WaitScreen.Line.PLACING -> tryNumber?.let { Copy.slop.line.placingTry(n = it) } ?: Copy.slop.line.placing
        WaitScreen.Line.WRITING -> Copy.slop.line.writing(count = wait.ask.entries ?: 0)
        WaitScreen.Line.CHECKING -> Copy.slop.line.checking
        WaitScreen.Line.READY -> Copy.slop.line.ready
        WaitScreen.Line.STOPPED -> if (yours) Copy.slop.over.stoppedYou else Copy.slop.over.stopped(name = host(wait))
        WaitScreen.Line.UNFINISHED -> Copy.slop.over.unfinished
        WaitScreen.Line.NO_CROSSWORD -> Copy.slop.over.noCrossword
        // The server tells a friend of a failure like any other. Nor would this, if it ever did not.
        WaitScreen.Line.REFUSED -> if (yours) Copy.slop.over.refused else Copy.slop.over.unfinished
    }

    /** What to do about there being no puzzle, or null where the buttons say so. */
    fun over(line: WaitScreen.Line, wait: SlopWait, yours: Boolean): String? = when {
        !line.isOver -> null
        !yours -> Copy.slop.over.friendBody(name = host(wait))
        line == WaitScreen.Line.REFUSED -> Copy.slop.over.refusedBody
        line == WaitScreen.Line.NO_CROSSWORD -> Copy.slop.over.noCrosswordBody
        else -> null
    }

    /** What puzzles of this size take, measured by the server: to ten seconds, and to the minute from two
     *  minutes up. Null until the server has said, since no app may say a time of its own. */
    fun usual(seconds: Double?): String? {
        if (seconds == null) return null
        val time = if (seconds < 115) Copy.slop.time.seconds(count = maxOf(10, (seconds / 10).roundToInt() * 10))
        else Copy.slop.time.minutes(count = (seconds / 60).roundToInt())
        return Copy.slop.wait.usual(time = time)
    }

    fun starting(entry: SlopPattern.Entry): String =
        Copy.slop.wait.starting(number = entry.number, direction = if (entry.isAcross) "across" else "down")

    // MARK: Why not

    /** They have had their puzzles, as an ask would be told, or null while they have not. */
    fun full(asking: SlopAsking?, now: Long): SlopFailure? {
        val at = asking?.nextAt?.takeIf { asking.left == 0 }?.let(WireTime::milliseconds) ?: return null
        return if (at > now) SlopFailure(APIErrorCode.SLOP_DAY_FULL, nextAt = asking.nextAt) else null
    }

    /** What the server says of asking before anyone does. `running` is not a reason to say anything: pressing
     *  the button leads to that puzzle. */
    fun hint(asking: SlopAsking?, now: Long): SlopFailure? = full(asking, now) ?: when {
        asking == null || asking.can -> null
        asking.why == "closed" -> SlopFailure(APIErrorCode.SLOP_CLOSED)
        asking.why == "busy" -> SlopFailure(APIErrorCode.SLOP_BUSY)
        else -> null
    }

    fun no(no: AskedWords.No): String = when (no) {
        AskedWords.No.SHORT -> Copy.slop.no.short
        AskedWords.No.LONG -> Copy.slop.no.long
        AskedWords.No.CHARACTERS -> Copy.slop.no.characters
    }

    /** Why nothing was asked, or why something else came to nothing. */
    fun whyNot(failure: SlopFailure, now: Long, clock: PersonClock, forCrew: Boolean = false): String = when (val why = failure.why) {
        // A crew has a limit of its own.
        is SlopFailure.Why.NoCrew -> why.said
        SlopFailure.Why.Often -> if (forCrew) Copy.crews.newGame.tooMany else Copy.slop.no.often
        SlopFailure.Why.NotOpen -> Copy.slop.no.notOpen
        SlopFailure.Why.SignedOut -> Copy.common.errors.unauthorized
        SlopFailure.Why.Offline -> Copy.common.errors.network
        SlopFailure.Why.Unknown -> Copy.common.errors.unknown
        is SlopFailure.Why.Code -> when (failure.code) {
            APIErrorCode.SLOP_WORDS -> no(AskedWords.No.entries.firstOrNull { it.key == failure.no } ?: AskedWords.No.CHARACTERS)
            APIErrorCode.SLOP_DAY_FULL -> until(failure.nextAt, now, clock) ?: Copy.slop.no.often
            APIErrorCode.SLOP_BUSY -> Copy.slop.no.busy
            APIErrorCode.SLOP_CLOSED -> Copy.slop.no.closed
            APIErrorCode.FULL_ACCOUNT_REQUIRED -> Copy.slop.no.guest
            APIErrorCode.DENIED -> Copy.slop.link.denied.body
            APIErrorCode.CREW_NOT_FOUND -> Copy.slop.no.crew
            else -> Copy.common.errors.unknown
        }
    }

    /** When they can ask again, by their own clock, with nothing said of how many are left: two counts can end
     *  here (PROTOCOL.md section 12e, "How many puzzles") and the server does not say which did. Null once
     *  that time has passed. */
    private fun until(nextAt: String?, now: Long, clock: PersonClock): String? = when (val coming = ComingMoment.of(nextAt, now, clock)) {
        is ComingMoment.Today -> Copy.slop.no.until.at(time = coming.time)
        is ComingMoment.Tomorrow -> Copy.slop.no.until.tomorrow(time = coming.time)
        is ComingMoment.Later -> Copy.slop.no.until.on(date = coming.date)
        null -> null
    }?.let(PlanWords::sentence)

    /** How many more they can ask for, said when it is one and not before. */
    fun left(asking: SlopAsking?): String? = if (asking?.left == 1) PlanWords.sentence(Copy.slop.ask.left(count = 1)) else null

    // MARK: The link

    /** The most names said before the rest are counted. */
    private const val NAMES_SAID = 5

    fun names(people: List<String?>): String {
        val names = people.map { it ?: Copy.common.someone }
        if (names.size <= NAMES_SAID) return CopyLists.names(names)
        return CopyLists.names(names.take(NAMES_SAID - 1) + Copy.crews.more(count = names.size - NAMES_SAID + 1))
    }

    fun asked(link: SlopLinkView): String {
        val name = link.host ?: Copy.common.someone
        return link.words?.let { Copy.slop.link.askedAbout(name = name, words = typeset(it)) } ?: Copy.slop.link.asked(name = name)
    }

    /** Who is there, or was. Null for a link with nobody to name. */
    fun company(link: SlopLinkView): String? {
        if (link.people.isEmpty()) return null
        val names = names(link.people)
        val count = link.people.size
        return when (link.state) {
            SlopLinkView.State.WAITING -> Copy.slop.link.waiting(names = names, count = count)
            SlopLinkView.State.ON -> Copy.slop.link.solving(names = names, count = count)
            SlopLinkView.State.SOLVED -> Copy.slop.link.solved(names = names, count = count)
            SlopLinkView.State.CLOSED, SlopLinkView.State.NEVER_MADE -> null
        }
    }
}
