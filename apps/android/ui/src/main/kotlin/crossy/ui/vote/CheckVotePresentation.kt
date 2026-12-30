// The check vote's presentation core (PROTOCOL.md section 10, D32), pure and tested: who sees what, what each person
// has answered, what a close comes to, its haptic and what TalkBack hears. The two keys and the clue bar (VoteLayer.kt)
// draw it; nothing here draws or keeps time. The words are in copy/check.yaml (design/check-vote/UX.md U1), and this
// decides which of them each viewer and beat reads. The twin of iOS CheckVotePresentation.

package crossy.ui.vote

import crossy.store.VoteView
import crossy.ui.CopyLists
import crossy.ui.RosterList
import crossy.ui.SolveHaptic
import crossy.ui.copy.Copy

/** How long Check puzzle is held to ask the room (UX.md U3). */
internal const val CHECK_HOLD_MS: Long = 600L

/** How far the hold has filled the control, 0 to 1. */
internal fun checkHoldFraction(heldMillis: Long): Float = (heldMillis.toFloat() / CHECK_HOLD_MS).coerceIn(0f, 1f)

/** The passing reveal's wash of the marks, in ascending order of the squares (UX.md U6). The grid calls [progress] with
 *  its own frame clock; under reduced motion every mark is there at once. */
internal object CheckWash {
    /** The breath after a passing close, before the marks. */
    const val BREATH_MS: Long = 600L

    /** The whole wash, whatever is wrong with the board. */
    const val MAX_MS: Long = 900L

    /** Each square's coat comes in over this long. */
    const val COAT_MS: Double = 360.0

    /** What each square waits after the one before, so that the last begins within half a second. */
    fun perCellDelayMs(n: Int): Double = if (n > 1) minOf(60.0, 500.0 / (n - 1)) else 0.0

    fun totalMs(n: Int): Double = if (n <= 0) 0.0 else perCellDelayMs(n) * (n - 1) + COAT_MS

    /** The coat of the square at this rank of [n], 0 to 1. */
    fun progress(rank: Int, n: Int, elapsedMs: Double): Double = ((elapsedMs - rank * perCellDelayMs(n)) / COAT_MS).coerceIn(0.0, 1.0)
}

/** The viewer's relation to the open vote: the proposer has answered by asking, an elector has an answer to give, and
 *  anybody else watches. */
internal enum class CheckVoteRole { PROPOSER, ELECTOR, NON_ELECTOR }

internal enum class ElectorBallot {
    APPROVED, REJECTED, UNVOTED;

    val hasVoted: Boolean get() = this != UNVOTED
}

/** One elector, in the electorate's own order. */
internal data class ElectorChip(val userId: String, val ballot: ElectorBallot)

/** The vote as one viewer has it. [proposerName]: null or empty for somebody who left the room or has no name, who reads
 *  as a teammate and never as an id. */
internal data class CheckVoteModel(val proposerId: String, val proposerName: String?, val electors: List<ElectorChip>, val viewerRole: CheckVoteRole) {
    /** Whoever asked reads the wait, and never their own name back. */
    val question: String
        get() = when {
            viewerRole == CheckVoteRole.PROPOSER -> Copy.check.vote.waiting
            proposerName.isNullOrEmpty() -> Copy.check.vote.proposalUnknown
            else -> Copy.check.vote.proposal(name = proposerName)
        }

    /** The same, with this person's answer in it. */
    fun answered(userId: String): CheckVoteModel =
        copy(electors = electors.map { if (it.userId == userId && !it.ballot.hasVoted) it.copy(ballot = ElectorBallot.APPROVED) else it })

    companion object {
        fun of(vote: VoteView, me: String?, nameFor: (String) -> String?) = CheckVoteModel(
            vote.by, nameFor(vote.by),
            vote.electorate.map { id ->
                ElectorChip(id, if (id in vote.approvals) ElectorBallot.APPROVED else if (id in vote.rejections) ElectorBallot.REJECTED else ElectorBallot.UNVOTED)
            },
            when (me) {
                vote.by -> CheckVoteRole.PROPOSER
                in vote.electorate -> CheckVoteRole.ELECTOR
                else -> CheckVoteRole.NON_ELECTOR
            },
        )
    }
}

/** The close reason's code in the catalog. TERMINAL is silent, since completion or the room's end has its own words, and
 *  so is a reason this build does not know: no line rather than a wrong one. */
internal fun closeReasonCode(reason: String?): String? = when (reason) {
    "REJECTED" -> "rejected"
    "EXPIRED" -> "expired"
    "GRID_BROKEN" -> "gridBroken"
    else -> null
}

/** What a vote came to. The clue bar says it, and keeps the last until the person does something in the room. */
internal sealed interface CheckVoteAct {
    data object None : CheckVoteAct

    /** The room said yes: said while the breath and the wash play on the board (U6). */
    data object Checking : CheckVoteAct

    /** The wash has landed. */
    data class Revealed(val count: Int) : CheckVoteAct

    /** The line, and the count for whoever asked, as one value. [reason]: the catalog's code. */
    data class Ended(val reason: String, val tally: Tally?) : CheckVoteAct

    /** How many said check, and how many it took. */
    data class Tally(val approvals: Int, val needed: Int)

    /** What a close is felt as (U9). A pass is felt as the marks come, and a terminal close not at all. */
    val haptic: SolveHaptic? get() = if (this is Ended) SolveHaptic.VOTE_FAILED else null

    companion object {
        fun ofClose(outcome: String, reason: String?, role: CheckVoteRole, approvals: Int, needed: Int): CheckVoteAct {
            if (outcome == "passed") return Checking
            val code = closeReasonCode(reason) ?: return None
            return Ended(code, Tally(approvals, needed).takeIf { role == CheckVoteRole.PROPOSER && outcome == "failed" })
        }
    }
}

/** What the clue bar says of a vote. [more]: how many said check, for whoever asked. [isPassing]: another follows it by
 *  itself. */
internal data class VoteCameTo(val text: String, val more: String? = null, val isPassing: Boolean = false)

internal object VoteWords {
    fun question(model: CheckVoteModel, word: VoteKeys.Word?, hasAnswered: Boolean, name: (String) -> String): String {
        if (word != null) return said(word)
        if (!hasAnswered) return model.question
        val waiting = model.electors.filter { !it.ballot.hasVoted }.map { name(it.userId) }
        return when (waiting.size) {
            0 -> Copy.check.vote.checking
            1 -> Copy.check.vote.waitingOne(name = waiting[0])
            2 -> Copy.check.vote.waitingTwo(first = waiting[0], second = waiting[1])
            else -> Copy.check.vote.waitingMany(count = waiting.size)
        }
    }

    fun said(word: VoteKeys.Word): String = when (word) {
        VoteKeys.Word.GIVEN -> Copy.check.vote.given
        VoteKeys.Word.NOT_SENT -> Copy.check.vote.notSent
    }

    fun said(act: CheckVoteAct): VoteCameTo? = when (act) {
        CheckVoteAct.None -> null
        CheckVoteAct.Checking -> VoteCameTo(Copy.check.vote.checking, isPassing = true)
        is CheckVoteAct.Revealed -> VoteCameTo(Copy.check.vote.toFix(count = act.count))
        is CheckVoteAct.Ended -> VoteCameTo(Copy.check.vote.ended(reason = act.reason), act.tally?.let { Copy.check.vote.saidCheck(approvals = it.approvals, needed = it.needed) })
    }

    // MARK: Spoken (U10)

    /** An elector hears that there is something to press, and anybody else the question alone. */
    fun opened(model: CheckVoteModel): String {
        val name = model.proposerName?.takeIf { it.isNotEmpty() }
        val words = Copy.check.vote.announce
        return when (model.viewerRole) {
            CheckVoteRole.PROPOSER -> words.proposed
            CheckVoteRole.ELECTOR -> name?.let { words.elector(name = it) } ?: words.electorUnknown
            CheckVoteRole.NON_ELECTOR -> name?.let { words.observer(name = it) } ?: words.observerUnknown
        }
    }

    fun closed(act: CheckVoteAct): String? = when (act) {
        CheckVoteAct.None -> null
        CheckVoteAct.Checking -> Copy.check.vote.checking
        is CheckVoteAct.Revealed -> Copy.check.vote.announce.toFix(count = act.count)
        is CheckVoteAct.Ended -> act.tally?.let { Copy.check.vote.announce.closedTally(reason = act.reason, approvals = it.approvals, needed = it.needed) }
            ?: Copy.check.vote.announce.closed(reason = act.reason)
    }

    /** Who is on which side, which the faces and the small pair's colours say to everybody else. Null while it is hidden
     *  from the reader (U5). */
    fun sides(people: List<Voter>, showsSides: Boolean): String? {
        if (!showsSides || people.isEmpty()) return null
        fun names(ballot: ElectorBallot) = people.filter { it.ballot == ballot }.map { RosterList.displayName(it.member) }
        val words = Copy.check.vote.voters
        return CopyLists.series(
            buildList {
                names(ElectorBallot.APPROVED).let { if (it.isNotEmpty()) add(words.checkIt(count = it.size, names = CopyLists.names(it))) }
                names(ElectorBallot.REJECTED).let { if (it.isNotEmpty()) add(words.keepSolving(count = it.size, names = CopyLists.names(it))) }
                names(ElectorBallot.UNVOTED).let { if (it.isNotEmpty()) add(words.waiting(count = it.size, names = CopyLists.names(it))) }
            },
        )
    }
}
