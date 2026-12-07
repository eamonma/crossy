// The Bench model's proof (PROTOCOL.md §10, D32; Wave 15.6 UX). Which catalog line each beat, role
// and reason reads (copy/check.yaml, compared against the accessors, never the English), the
// five-beat phase timing, the elector chip states, the hold-to-propose timing, and the proposer-only
// post-fail tally are pinned here, so a drift in the UX contract fails a headless test, not just a
// device review. Names cite the spec beat or the invariant. Twin idiom of ReactionModelTests /
// StickerEnvelopeTests.

package crossy.ui

import crossy.store.VoteView
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class CheckVoteBenchModelTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val expires = "2026-07-07T00:00:30Z"
    private fun vote(
        approvals: List<String> = listOf("u1"),
        rejections: List<String> = emptyList(),
        electorate: List<String> = listOf("u1", "u2", "u3"),
        needed: Int = 2,
        by: String = "u1",
    ) = VoteView(31, by, electorate, approvals, rejections, needed, expires)

    private val names: (String) -> String = { if (it == "u1") "Ana" else it }

    // --- The proposal line: proposer, other, and departed/unknown (Wave 15.9a owner ruling) ---

    @Test
    fun theProposerSeesTheRoomNotTheirOwnNameAndUnknownStaysCollective_D32() {
        val v = vote(by = "u1") // u1 is Ana
        assertEquals(
            Copy.check.vote.waiting,
            CheckVoteBenchModel.proposalLine(v, selfUserId = "u1", proposerName = "Ana"),
            "the proposer never reads their own name in the third person",
        )
        assertEquals(
            Copy.check.vote.proposal(name = "Ana"),
            CheckVoteBenchModel.proposalLine(v, selfUserId = "u2", proposerName = "Ana"),
            "others read the proposer's question",
        )
        assertEquals(
            Copy.check.vote.proposalUnknown,
            CheckVoteBenchModel.proposalLine(v, selfUserId = "u2", proposerName = null),
            "a departed/unknown proposer reads its own sentence, never a raw id",
        )
    }

    @Test
    fun anUnknownElectorsChipFallsBackToPlayerNotARawId_D32() {
        val chips = CheckVoteBenchModel.chips(vote(), selfUserId = "u2", names = { null })
        assertTrue(chips.all { it.name == Copy.room.unnamedPerson }, "an unresolved elector chip reads unnamedPerson, never its userId")
    }

    // --- The merged chip summary: the room's only tally for TalkBack (U5, Wave 15.9a) ---

    @Test
    fun chipSummaryMergesTheBallotStateForTalkBack_U5() {
        val chips = CheckVoteBenchModel.chips(
            vote(approvals = listOf("u1", "u2"), rejections = emptyList(), electorate = listOf("u1", "u2", "u3")),
            selfUserId = "u3",
            names = { mapOf("u1" to "Ana", "u2" to "Ben", "u3" to "Cleo")[it] },
        )
        assertEquals(
            Copy.common.list.series(
                first = Copy.check.vote.voters.checkIt(count = 2, names = Copy.common.list.two(first = "Ana", second = "Ben")),
                rest = Copy.check.vote.voters.waiting(count = 1, names = "Cleo"),
            ),
            CheckVoteBenchModel.chipsSummary(chips),
        )
        val split = CheckVoteBenchModel.chips(
            vote(approvals = listOf("u1"), rejections = listOf("u2"), electorate = listOf("u1", "u2", "u3", "u4")),
            selfUserId = "u4",
            names = { mapOf("u1" to "Ana", "u2" to "Ben", "u3" to "Cleo", "u4" to "Dan")[it] },
        )
        assertEquals(
            Copy.common.list.series(
                first = Copy.check.vote.voters.checkIt(count = 1, names = "Ana"),
                rest = Copy.common.list.series(
                    first = Copy.check.vote.voters.keepSolving(count = 1, names = "Ben"),
                    rest = Copy.check.vote.voters.waiting(count = 2, names = Copy.common.list.two(first = "Cleo", second = "Dan")),
                ),
            ),
            CheckVoteBenchModel.chipsSummary(split),
            "each ballot state gets its own clause, counted for its plural",
        )
        assertEquals("", CheckVoteBenchModel.chipsSummary(emptyList()), "an empty electorate says nothing")
    }

    // --- Chips: the floor and the division (PROTOCOL.md §10) ---

    @Test
    fun chipsCarryBallotAndRoleStateInElectorateOrder_D32() {
        val chips = CheckVoteBenchModel.chips(
            vote(approvals = listOf("u1"), rejections = listOf("u2")),
            selfUserId = "u3",
            names = names,
        )
        assertEquals(listOf("u1", "u2", "u3"), chips.map { it.userId }, "electorate order (ascending, INV-1)")
        assertEquals(ChipVote.APPROVED, chips[0].vote)
        assertTrue(chips[0].isProposer, "the proposer opened approved")
        assertEquals("Ana", chips[0].name)
        assertEquals(ChipVote.REJECTED, chips[1].vote)
        assertEquals(ChipVote.UNVOTED, chips[2].vote, "an unvoted elector is dimmed")
        assertTrue(chips[2].isSelf)
    }

    // --- Verbs: proposer sees none, non-elector reads only, unvoted elector votes ---

    @Test
    fun verbsShowOnlyForAStillUnvotedElector_D32() {
        val v = vote(approvals = listOf("u1")) // u1 proposer/approved, u2/u3 unvoted
        assertFalse(CheckVoteBenchModel.showVerbs(v, "u1"), "the proposer already voted: chips, no verbs")
        assertTrue(CheckVoteBenchModel.showVerbs(v, "u2"), "an unvoted elector votes")
        assertFalse(CheckVoteBenchModel.showVerbs(v, "u9"), "a non-elector reads only")
        assertFalse(CheckVoteBenchModel.showVerbs(null, "u2"), "no open vote: no verbs")
        val voted = vote(approvals = listOf("u1", "u2"))
        assertFalse(CheckVoteBenchModel.showVerbs(voted, "u2"), "a voted elector sees no verbs (immutable ballot)")
    }

    // --- Hold-to-propose: the call (Wave 15.6) ---

    @Test
    fun holdFillsOverSixHundredMillisAndCompletesAtThreshold_D32() {
        assertEquals(0f, CheckVoteBenchModel.holdFraction(0L), 0.001f)
        assertEquals(0.5f, CheckVoteBenchModel.holdFraction(300L), 0.001f)
        assertEquals(1f, CheckVoteBenchModel.holdFraction(600L), 0.001f)
        assertEquals(1f, CheckVoteBenchModel.holdFraction(900L), 0.001f, "clamps at full")
        assertFalse(CheckVoteBenchModel.holdComplete(599L), "an early release cancels")
        assertTrue(CheckVoteBenchModel.holdComplete(600L))
    }

    // --- The reveal: passed close (PROTOCOL.md §10) ---

    @Test
    fun aPassingRevealReadsCheckingThenToFix_D32() {
        val r = VoteResolution.Passed(wrongCells = 4, startedAt = 0L)
        // "{n} to fix" lands LAST (U6): it holds "Checking…" through the breath AND the wash, then the
        // count arrives at breath + wash, not at the wash's first frame.
        assertEquals(Copy.check.vote.checking, CheckVoteBenchModel.resolutionLine(r, 100L), "the breath reads Checking…")
        assertEquals(Copy.check.vote.checking, CheckVoteBenchModel.resolutionLine(r, 700L), "the wash still reads Checking…")
        val landsAt = VoteBenchTiming.REVEAL_BREATH_MS + VoteBenchTiming.WASH_MAX_MS
        assertEquals(Copy.check.vote.toFix(count = 4), CheckVoteBenchModel.resolutionLine(r, landsAt), "the count lands after breath + wash")
        // Reduced motion has no breath or wash: the marks and the line apply instantly (U6).
        assertEquals(Copy.check.vote.toFix(count = 4), CheckVoteBenchModel.resolutionLine(r, 0L, reduceMotion = true), "reduced motion lands instantly")
        assertEquals(0f, CheckVoteBenchModel.washProgress(r, 100L), 0.001f, "no wash during the breath")
        assertTrue(CheckVoteBenchModel.washProgress(r, 700L) > 0f, "the wash begins after the breath")
        assertNull(CheckVoteBenchModel.proposerTally(r), "a passing close shows no tally")
    }

    // --- The recess: failed/cancelled (PROTOCOL.md §10) ---

    @Test
    fun eachNonPassingReasonHasItsOneCalmLine_D32() {
        fun ended(reason: String?, isProposer: Boolean = false) =
            VoteResolution.Ended(reason, approvalsAtClose = 1, needed = 2, isProposer = isProposer, startedAt = 0L)
        assertEquals(Copy.check.vote.closed(reason = "rejected"), CheckVoteBenchModel.resolutionLine(ended("REJECTED"), 0L))
        assertEquals(Copy.check.vote.closed(reason = "expired"), CheckVoteBenchModel.resolutionLine(ended("EXPIRED"), 0L))
        assertEquals(Copy.check.vote.closed(reason = "gridBroken"), CheckVoteBenchModel.resolutionLine(ended("GRID_BROKEN"), 0L))
        assertNull(CheckVoteBenchModel.resolutionLine(ended("TERMINAL"), 0L), "TERMINAL shows no line")
    }

    @Test
    fun theTallyIsProposerOnlyAndPostFailOnly_D32() {
        fun ended(isProposer: Boolean, reason: String = "REJECTED") =
            VoteResolution.Ended(reason, approvalsAtClose = 1, needed = 2, isProposer = isProposer, startedAt = 0L)
        assertEquals(Copy.check.vote.tally(approvals = 1, needed = 2), CheckVoteBenchModel.proposerTally(ended(isProposer = true)))
        assertNull(CheckVoteBenchModel.proposerTally(ended(isProposer = false)), "the room never sees the tally")
        assertNull(CheckVoteBenchModel.proposerTally(ended(isProposer = true, reason = "TERMINAL")), "no tally on a TERMINAL close")
    }

    // --- Recess timing: the Bench withdraws, no try-again ---

    @Test
    fun theResolvedBenchWithdrawsAfterItsRecess_D32() {
        val passed = VoteResolution.Passed(wrongCells = 1, startedAt = 0L)
        assertFalse(CheckVoteBenchModel.resolutionComplete(passed, 3000L))
        assertTrue(CheckVoteBenchModel.resolutionComplete(passed, 600L + 2500L), "reveal breath + recess, then withdraw")
        val ended = VoteResolution.Ended("EXPIRED", 1, 2, isProposer = false, startedAt = 0L)
        assertFalse(CheckVoteBenchModel.resolutionComplete(ended, 2000L))
        assertTrue(CheckVoteBenchModel.resolutionComplete(ended, 2500L))
    }

    // --- The ascending mark wash (UX.md U6) ---

    @Test
    fun theWashStaggersAscendingAndLandsUnder900ms_U6() {
        // The per-cell delay is min(60, 500/(n-1)); a single mark has no stagger.
        assertEquals(0.0, CheckWash.perCellDelayMs(1), 0.001)
        assertEquals(60.0, CheckWash.perCellDelayMs(2), 0.001) // 500/1 clamps to 60
        assertEquals(500.0 / 9, CheckWash.perCellDelayMs(10), 0.001) // ~55.6, under the 60 cap
        assertEquals(500.0 / 99, CheckWash.perCellDelayMs(100), 0.001) // tiny stagger for a dense board
        // The whole wash stays under 900 ms for every n (the last start + one 360 ms coat).
        for (n in intArrayOf(1, 2, 3, 10, 50, 100, 1000)) {
            assertTrue(CheckWash.totalMs(n) < 900.0, "n=$n wash must land under 900 ms, was ${CheckWash.totalMs(n)}")
        }
    }

    @Test
    fun eachMarkFadesInOverItsCoatAfterItsStaggeredStart_U6() {
        val n = 4
        val delay = CheckWash.perCellDelayMs(n) // 60 ms (500/3 -> clamped)
        // The first mark starts at 0 and is full at one coat; a later mark waits its stagger.
        assertEquals(0.0, CheckWash.progress(0, n, 0.0), 0.001, "rank 0 begins at the wash start")
        assertEquals(1.0, CheckWash.progress(0, n, CheckWash.COAT_MS), 0.001, "rank 0 full after one coat")
        assertEquals(0.0, CheckWash.progress(2, n, 2 * delay), 0.001, "rank 2 only begins at its stagger")
        assertEquals(1.0, CheckWash.progress(2, n, 2 * delay + CheckWash.COAT_MS), 0.001, "rank 2 full one coat later")
        assertEquals(0.5, CheckWash.progress(1, n, delay + CheckWash.COAT_MS / 2), 0.001, "mid-coat is half in")
        assertEquals(1.0, CheckWash.progress(3, n, 10_000.0), 0.001, "clamps to full")
    }

    // --- TalkBack (polite) ---

    @Test
    fun theRevealAnnouncesItsCountAsASentence_a11y() {
        assertEquals(Copy.check.vote.announce.toFix(count = 2), CheckVoteBenchModel.resolutionAnnouncement(VoteResolution.Passed(2, 0L)))
        assertEquals(Copy.check.vote.announce.toFix(count = 1), CheckVoteBenchModel.resolutionAnnouncement(VoteResolution.Passed(1, 0L)))
    }

    // --- The card's viewer role (PROTOCOL.md §10, D32; Wave 15.12) ---

    @Test
    fun theViewerRoleIsProposerElectorOrNonElector_D32() {
        val v = vote(by = "u1", electorate = listOf("u1", "u2", "u3"))
        assertEquals(CheckVoteRole.PROPOSER, CheckVoteBenchModel.role(v, "u1"), "the proposer")
        assertEquals(CheckVoteRole.ELECTOR, CheckVoteBenchModel.role(v, "u2"), "an elector")
        assertEquals(CheckVoteRole.NON_ELECTOR, CheckVoteBenchModel.role(v, "u9"), "off the electorate reads only")
        assertEquals(CheckVoteRole.NON_ELECTOR, CheckVoteBenchModel.role(v, null), "no self is a reader")
    }

    // --- The card's dismissal policy (Wave 15.12 card ruling, mirror of iOS CheckVoteCardPolicy) ---

    @Test
    fun onlyAnElectorWithACastableBallotIsHeldByTheCard_D32() {
        // The elector's ballot is the exit: their card never dismisses while a ballot is open.
        assertFalse(CheckVoteCardPolicy.isDismissible(CheckVoteRole.ELECTOR, hasOpenBallot = true))
        // Everyone without a castable ballot may put the card away and return to the board.
        assertTrue(CheckVoteCardPolicy.isDismissible(CheckVoteRole.ELECTOR, hasOpenBallot = false), "a voted elector may dismiss")
        assertTrue(CheckVoteCardPolicy.isDismissible(CheckVoteRole.PROPOSER, hasOpenBallot = false), "the proposer has no ballot")
        assertTrue(CheckVoteCardPolicy.isDismissible(CheckVoteRole.NON_ELECTOR, hasOpenBallot = false), "a non-elector reads only")
    }

    @Test
    fun theCardBindsTheDismissalToTheLiveVoteAndSelf_D32() {
        val v = vote(approvals = listOf("u1")) // u1 proposer/approved, u2/u3 unvoted electors
        assertFalse(CheckVoteBenchModel.cardDismissible(v, "u2"), "an unvoted elector is held by their ballot")
        assertTrue(CheckVoteBenchModel.cardDismissible(v, "u1"), "the proposer may dismiss")
        assertTrue(CheckVoteBenchModel.cardDismissible(v, "u9"), "a non-elector may dismiss")
        val voted = vote(approvals = listOf("u1", "u2"))
        assertTrue(CheckVoteBenchModel.cardDismissible(voted, "u2"), "a rejoined already-voted elector may dismiss")
    }

    // --- The open announcement, per role (Wave 15.12, mirror of iOS CheckVoteAnnouncement.opened) ---

    @Test
    fun theOpenAnnouncementSpeaksPerRole_a11y() {
        assertEquals(Copy.check.vote.announce.proposed, CheckVoteBenchModel.openAnnouncement(CheckVoteRole.PROPOSER, "Ana"))
        assertEquals(Copy.check.vote.announce.proposed, CheckVoteBenchModel.openAnnouncement(CheckVoteRole.PROPOSER, null))
        assertEquals(Copy.check.vote.announce.elector(name = "Ana"), CheckVoteBenchModel.openAnnouncement(CheckVoteRole.ELECTOR, "Ana"))
        assertEquals(Copy.check.vote.announce.observer(name = "Ana"), CheckVoteBenchModel.openAnnouncement(CheckVoteRole.NON_ELECTOR, "Ana"))
        // An unknown proposer is its own sentence, never a substituted name (U1).
        assertEquals(Copy.check.vote.announce.electorUnknown, CheckVoteBenchModel.openAnnouncement(CheckVoteRole.ELECTOR, null))
        assertEquals(Copy.check.vote.announce.observerUnknown, CheckVoteBenchModel.openAnnouncement(CheckVoteRole.NON_ELECTOR, null))
    }

    // --- The close announcement: the line, with the proposer's tally when it stands (mirror of iOS closed()) ---

    @Test
    fun theCloseAnnouncementCarriesTheProposerTally_a11y() {
        fun ended(reason: String?, isProposer: Boolean) =
            VoteResolution.Ended(reason, approvalsAtClose = 1, needed = 2, isProposer = isProposer, startedAt = 0L)
        for ((wire, code) in listOf("REJECTED" to "rejected", "EXPIRED" to "expired", "GRID_BROKEN" to "gridBroken")) {
            assertEquals(
                Copy.check.vote.announce.closedTally(reason = code, approvals = 1, needed = 2),
                CheckVoteBenchModel.closeAnnouncement(ended(wire, isProposer = true)),
                "$wire: the proposer hears the line with the tally the card shows them",
            )
            assertEquals(
                Copy.check.vote.announce.closed(reason = code),
                CheckVoteBenchModel.closeAnnouncement(ended(wire, isProposer = false)),
                "$wire: the room never hears the tally",
            )
        }
        assertNull(CheckVoteBenchModel.closeAnnouncement(ended("SOME_FUTURE_REASON", isProposer = true)), "an unknown reason is silent")
        val terminal = VoteResolution.Ended("TERMINAL", 1, 2, isProposer = true, startedAt = 0L)
        assertNull(CheckVoteBenchModel.closeAnnouncement(terminal), "a terminal close is silent")
        assertNull(CheckVoteBenchModel.closeAnnouncement(VoteResolution.Passed(2, 0L)), "a pass speaks through the capsule, not the card")
    }
}
