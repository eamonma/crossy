// The check vote's presentation core (PROTOCOL.md section 10, D32), the twin of iOS CheckVotePresentationTests by name:
// which message each viewer and beat reads, against the accessors and never their English, what each person has
// answered, what a close comes to, its haptic and what TalkBack hears. The wash of the marks is Android's own clock.

package crossy.ui.vote

import crossy.store.VoteView
import crossy.ui.SolveHaptic
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class CheckVotePresentationTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun vote(
        by: String = "u1", electorate: List<String> = listOf("u1", "u2", "u3"), approvals: List<String> = listOf("u1"), rejections: List<String> = emptyList(), needed: Int = 2,
    ) = VoteView(31, by, electorate, approvals, rejections, needed, "2026-07-07T00:00:30Z")

    private fun model(vote: VoteView = vote(), me: String?, name: String? = "Ada") = CheckVoteModel.of(vote, me) { name }

    private fun close(outcome: String, reason: String?, role: CheckVoteRole = CheckVoteRole.ELECTOR) = CheckVoteAct.ofClose(outcome, reason, role, approvals = 1, needed = 2)

    // MARK: The close lines (design/check-vote/UX.md U1)

    @Test
    fun checkingUsesTheSingleEllipsisCharacter_U1() {
        assertTrue(Copy.check.vote.checking.endsWith("…"))
        assertFalse(Copy.check.vote.checking.contains("..."))
    }

    @Test
    fun oneCalmLinePerCloseReason_D32() {
        fun line(outcome: String, reason: String?) = VoteWords.said(close(outcome, reason))?.takeIf { !it.isPassing }?.text
        val lines = listOf(line("failed", "REJECTED"), line("failed", "EXPIRED"), line("cancelled", "GRID_BROKEN"))
        assertEquals(listOf("rejected", "expired", "gridBroken").map { Copy.check.vote.ended(reason = it) }, lines)
        assertEquals(3, lines.toSet().size)
        assertNull(line("cancelled", "TERMINAL"), "completion has its own words")
        assertNull(line("passed", null), "a pass is told by the marks")
        assertNull(line("cancelled", "SOME_FUTURE_REASON"), "no line rather than a wrong one")
    }

    // MARK: Who sees what

    @Test
    fun roles_D32() {
        assertEquals(CheckVoteRole.PROPOSER, model(me = "u1").viewerRole)
        assertEquals(CheckVoteRole.ELECTOR, model(me = "u2").viewerRole)
        assertEquals(CheckVoteRole.NON_ELECTOR, model(me = "u9").viewerRole)
        assertEquals(CheckVoteRole.NON_ELECTOR, model(me = null).viewerRole)
    }

    @Test
    fun theProposersLineIsWaitingForTheRoom_U1() {
        assertEquals(Copy.check.vote.waiting, model(me = "u1").question)
        assertEquals(Copy.check.vote.proposal(name = "Ada"), model(me = "u2").question)
    }

    @Test
    fun aDepartedProposerReadsAsATeammate_U1() {
        for (name in listOf(null, "")) assertEquals(Copy.check.vote.proposalUnknown, model(me = "u2", name = name).question)
    }

    @Test
    fun chipsFollowElectorateOrderWithBallots_D32() {
        val chips = model(vote(rejections = listOf("u3")), me = "u2").electors
        assertEquals(listOf("u1", "u2", "u3"), chips.map { it.userId })
        assertEquals(listOf(ElectorBallot.APPROVED, ElectorBallot.UNVOTED, ElectorBallot.REJECTED), chips.map { it.ballot })
        assertEquals(listOf(true, false, true), chips.map { it.ballot.hasVoted })
    }

    // MARK: The close, as one value

    @Test
    fun aFailedCloseCarriesLineAndProposerTallyTogether_U5() {
        for (reason in listOf("REJECTED", "EXPIRED")) {
            val act = close("failed", reason, CheckVoteRole.PROPOSER)
            assertEquals(CheckVoteAct.Tally(1, 2), (act as CheckVoteAct.Ended).tally)
            assertEquals(Copy.check.vote.saidCheck(approvals = 1, needed = 2), VoteWords.said(act)?.more)
        }
    }

    @Test
    fun electorAndReaderSeeNoTally_U5() {
        for (role in listOf(CheckVoteRole.ELECTOR, CheckVoteRole.NON_ELECTOR)) assertNull(VoteWords.said(close("failed", "REJECTED", role))?.more)
    }

    @Test
    fun aGridBrokenCloseCarriesNoTally_U1() {
        assertNull(VoteWords.said(close("cancelled", "GRID_BROKEN", CheckVoteRole.PROPOSER))?.more)
    }

    @Test
    fun aPassedCloseResolvesToChecking_U6() {
        assertEquals(CheckVoteAct.Checking, close("passed", null))
        assertTrue(VoteWords.said(CheckVoteAct.Checking)!!.isPassing)
        assertEquals(Copy.check.vote.toFix(count = 4), VoteWords.said(CheckVoteAct.Revealed(4))?.text)
    }

    @Test
    fun aTerminalCloseIsSilent_U1() = assertEquals(CheckVoteAct.None, close("cancelled", "TERMINAL"))

    @Test
    fun closeHaptics_D32() {
        for ((outcome, reason) in listOf("failed" to "REJECTED", "failed" to "EXPIRED", "cancelled" to "GRID_BROKEN")) {
            assertEquals(SolveHaptic.VOTE_FAILED, close(outcome, reason).haptic)
        }
        assertNull(close("cancelled", "TERMINAL").haptic)
        assertNull(close("passed", null).haptic, "timed to the wash, not to the close")
    }

    // MARK: TalkBack (U10)

    @Test
    fun openAnnouncementPerRole_U10() {
        assertEquals(Copy.check.vote.announce.proposed, VoteWords.opened(model(me = "u1")))
        assertEquals(Copy.check.vote.announce.elector(name = "Ada"), VoteWords.opened(model(me = "u2")))
        assertEquals(Copy.check.vote.announce.observer(name = "Ada"), VoteWords.opened(model(me = "u9")))
    }

    @Test
    fun openAnnouncementForAnUnknownProposer_U10() {
        assertEquals(Copy.check.vote.announce.electorUnknown, VoteWords.opened(model(me = "u2", name = null)))
        assertEquals(Copy.check.vote.announce.observerUnknown, VoteWords.opened(model(me = "u9", name = null)))
    }

    @Test
    fun closeAnnouncementCarriesTheProposersTally_U10() {
        assertEquals(Copy.check.vote.announce.closedTally(reason = "rejected", approvals = 1, needed = 2), VoteWords.closed(close("failed", "REJECTED", CheckVoteRole.PROPOSER)))
        assertEquals(Copy.check.vote.announce.closed(reason = "expired"), VoteWords.closed(close("failed", "EXPIRED")))
        assertNotEquals(VoteWords.closed(close("failed", "REJECTED")), VoteWords.closed(close("failed", "EXPIRED")))
        assertEquals(Copy.check.vote.checking, VoteWords.closed(CheckVoteAct.Checking))
        assertEquals(Copy.check.vote.announce.toFix(count = 3), VoteWords.closed(CheckVoteAct.Revealed(3)))
        assertNull(VoteWords.closed(CheckVoteAct.None))
    }

    /** The faces are the only count the room has (U5), so TalkBack hears who is on which side, once that is to be seen. */
    @Test
    fun whoIsOnWhichSideIsSpoken_onlyOnceItIsToBeSeen_U5() {
        val people = VoteSample.voters(4).mapIndexed { i, one -> if (i == 2) one.copy(ballot = ElectorBallot.REJECTED) else one }
        assertNull(VoteWords.sides(people, showsSides = false))
        val said = VoteWords.sides(people, showsSides = true)!!
        assertTrue(Copy.check.vote.voters.checkIt(count = 1, names = "Mara Lindqvist-Hughes") in said, said)
        assertTrue(Copy.check.vote.voters.keepSolving(count = 1, names = "Leon") in said, said)
    }

    // MARK: The wash of the marks (UX.md U6)

    @Test
    fun theWashStaggersAscendingAndLandsUnder900ms_U6() {
        assertEquals(0.0, CheckWash.perCellDelayMs(1), 0.001)
        assertEquals(60.0, CheckWash.perCellDelayMs(2), 0.001)
        assertEquals(500.0 / 9, CheckWash.perCellDelayMs(10), 0.001)
        for (n in intArrayOf(1, 2, 3, 10, 50, 100, 1000)) assertTrue(CheckWash.totalMs(n) < CheckWash.MAX_MS, "$n marks: ${CheckWash.totalMs(n)}")
    }

    @Test
    fun eachMarkFadesInOverItsCoatAfterItsStaggeredStart_U6() {
        val n = 4
        val delay = CheckWash.perCellDelayMs(n)
        assertEquals(0.0, CheckWash.progress(0, n, 0.0), 0.001)
        assertEquals(1.0, CheckWash.progress(0, n, CheckWash.COAT_MS), 0.001)
        assertEquals(0.0, CheckWash.progress(2, n, 2 * delay), 0.001)
        assertEquals(1.0, CheckWash.progress(2, n, 2 * delay + CheckWash.COAT_MS), 0.001)
        assertEquals(0.5, CheckWash.progress(1, n, delay + CheckWash.COAT_MS / 2), 0.001)
        assertEquals(1.0, CheckWash.progress(3, n, 10_000.0), 0.001)
    }
}
