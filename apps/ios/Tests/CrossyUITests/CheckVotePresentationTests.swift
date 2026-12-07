// The check vote's presentation core (PROTOCOL.md §10, D32; Wave 15.10 card rulings). The words
// are in copy/check.yaml (design/check-vote/UX.md U1); these tests hold which message each
// viewer and beat reads, against the accessors, never their English: the role derivation, chip
// states, solo suppression, the close act (resolution line + proposer tally as ONE value), the
// card's dismissal policy, the landing haptic, and the VoiceOver announcements, without a view.

import CrossyCopy
import CrossyProtocol
import CrossyStore
import XCTest

@testable import CrossyUI

final class CheckVotePresentationTests: XCTestCase {

    private func vote(
        openedSeq: Int = 31, by: String = "u1", electorate: [String] = ["u1", "u2", "u3"],
        approvals: [String] = ["u1"], rejections: [String] = [], needed: Int = 2,
        expiresAt: String = "2026-07-07T00:00:30Z"
    ) -> CheckVoteState {
        CheckVoteState(
            openedSeq: openedSeq, by: by, electorate: electorate, approvals: approvals,
            rejections: rejections, needed: needed, expiresAt: expiresAt)
    }

    // MARK: - The close lines (design/check-vote/UX.md U1)

    // "Checking…" is the single ellipsis character on every platform, never three periods.
    func test_checkingUsesTheSingleEllipsisCharacter_U1() {
        XCTAssertTrue(Copy.check.vote.checking.hasSuffix("\u{2026}"))
        XCTAssertFalse(Copy.check.vote.checking.contains("..."))
    }

    func test_recessLinePerCloseReason_D32() {
        func line(_ outcome: CheckVoteOutcome, _ reason: CheckVoteCloseReason?) -> String? {
            guard case .resolution(let resolution) = CheckVoteCloseAct.forClose(
                outcome: outcome, reason: reason, viewerRole: .elector, approvals: 1, needed: 2)
            else { return nil }
            return resolution.line
        }
        XCTAssertEqual(line(.failed, .rejected), Copy.check.vote.closed(reason: "rejected"))
        XCTAssertEqual(line(.failed, .expired), Copy.check.vote.closed(reason: "expired"))
        XCTAssertEqual(line(.cancelled, .gridBroken), Copy.check.vote.closed(reason: "gridBroken"))
        XCTAssertEqual(
            Set([line(.failed, .rejected), line(.failed, .expired), line(.cancelled, .gridBroken)])
                .count, 3, "one calm line per reason")
        XCTAssertNil(line(.cancelled, .terminal), "a terminal close carries no line")
        XCTAssertNil(line(.passed, nil), "a pass reveals through the mark wash, not a recess line")
    }

    // MARK: - Role derivation (PROTOCOL.md §10, D32)

    func test_proposerSeesNoVerbs_D32() {
        let model = CheckVoteCardModel.make(vote: vote(), selfUserId: "u1", nameFor: { _ in "Ada" })!
        XCTAssertEqual(model.viewerRole, .proposer)
        XCTAssertFalse(model.showsVerbs(selfUserId: "u1"), "the proposer already approved: no verbs")
    }

    // The proposer never reads their own name back (owner ruling 2026-07-18): their line is
    // the wait itself.
    func test_proposerLineIsWaitingForTheRoom_U1() {
        let proposer = CheckVoteCardModel.make(vote: vote(), selfUserId: "u1", nameFor: { _ in "Ada" })!
        XCTAssertEqual(proposer.proposalLine, Copy.check.vote.waiting)
        let elector = CheckVoteCardModel.make(vote: vote(), selfUserId: "u2", nameFor: { _ in "Ada" })!
        XCTAssertEqual(elector.proposalLine, Copy.check.vote.proposal(name: "Ada"))
    }

    func test_unvotedElectorSeesVerbs_D32() {
        let model = CheckVoteCardModel.make(vote: vote(), selfUserId: "u2", nameFor: { _ in "Ada" })!
        XCTAssertEqual(model.viewerRole, .elector)
        XCTAssertTrue(model.showsVerbs(selfUserId: "u2"))
    }

    func test_votedElectorLosesVerbs_D32() {
        let v = vote(approvals: ["u1"], rejections: ["u2"])
        let model = CheckVoteCardModel.make(vote: v, selfUserId: "u2", nameFor: { _ in "Ada" })!
        XCTAssertFalse(model.showsVerbs(selfUserId: "u2"), "one immutable ballot: no more verbs")
    }

    func test_nonElectorReadsOnly_D32() {
        let model = CheckVoteCardModel.make(vote: vote(), selfUserId: "u9", nameFor: { _ in "Ada" })!
        XCTAssertEqual(model.viewerRole, .nonElector)
        XCTAssertFalse(model.showsVerbs(selfUserId: "u9"))
    }

    // A departed or unknown proposer reads as a neutral teammate, its own sentence, never the
    // raw userId (owner ruling 2026-07-18: a raw user id never renders). A blank name too.
    func test_departedProposerReadsAsATeammate_U1() {
        let model = CheckVoteCardModel.make(vote: vote(by: "u1"), selfUserId: "u2", nameFor: { _ in nil })!
        XCTAssertNil(model.proposerName)
        XCTAssertEqual(model.proposalLine, Copy.check.vote.proposalUnknown)
        XCTAssertFalse(model.proposalLine.contains("u1"))
        let blank = CheckVoteCardModel.make(vote: vote(by: "u1"), selfUserId: "u2", nameFor: { _ in "" })!
        XCTAssertEqual(blank.proposalLine, Copy.check.vote.proposalUnknown)
    }

    // MARK: - Chip states, electorate order, dimming (U5: faces, not numbers)

    func test_chipsFollowElectorateOrderWithBallots_D32() {
        let v = vote(electorate: ["u1", "u2", "u3"], approvals: ["u1"], rejections: ["u3"])
        let model = CheckVoteCardModel.make(vote: v, selfUserId: "u2", nameFor: { _ in nil })!
        XCTAssertEqual(model.electors.map(\.userId), ["u1", "u2", "u3"])
        XCTAssertEqual(model.electors.map(\.ballot), [.approved, .unvoted, .rejected])
        XCTAssertFalse(model.electors[1].ballot.hasVoted, "an unvoted chip is dimmed")
        XCTAssertTrue(model.electors[0].ballot.hasVoted)
    }

    // MARK: - Solo suppression (PROTOCOL.md §10, D32)

    func test_soloVoteShowsNoCard_D32() {
        XCTAssertFalse(
            CheckVoteCardModel.shouldPresent(vote: vote(electorate: ["u1"], needed: 1)),
            "a solo electorate auto-passes: no chrome for a frame")
    }

    func test_multiplayerVoteShowsCard_D32() {
        XCTAssertTrue(CheckVoteCardModel.shouldPresent(vote: vote()))
    }

    func test_noVoteShowsNoCard_D32() {
        XCTAssertFalse(CheckVoteCardModel.shouldPresent(vote: nil))
        XCTAssertNil(CheckVoteCardModel.make(vote: nil, selfUserId: "u1", nameFor: { _ in nil }))
    }

    // MARK: - The close act (Wave 15.10): the line and the tally are ONE value

    // A failed close carries the calm line AND the proposer's tally together. Main's if/else
    // rendered the line OR the tally, shadowing the tally into dead code; the act is one
    // value the view renders whole, so the bug cannot re-enter.
    func test_failedCloseCarriesLineAndProposerTallyTogether_U5() {
        let act = CheckVoteCloseAct.forClose(
            outcome: .failed, reason: .rejected, viewerRole: .proposer, approvals: 1, needed: 2)
        let expected = CheckVoteResolution(
            reason: .rejected, proposerTally: .init(approvals: 1, needed: 2))
        XCTAssertEqual(act, .resolution(expected))
        XCTAssertEqual(expected.line, Copy.check.vote.closed(reason: "rejected"))
        XCTAssertEqual(expected.tally, Copy.check.vote.tally(approvals: 1, needed: 2))
    }

    func test_electorAndReaderSeeNoTally_U5() {
        for role in [CheckVoteViewerRole.elector, .nonElector] {
            let act = CheckVoteCloseAct.forClose(
                outcome: .failed, reason: .rejected, viewerRole: role, approvals: 1, needed: 2)
            XCTAssertEqual(
                act,
                .resolution(CheckVoteResolution(reason: .rejected, proposerTally: nil)),
                "no tallies render for the room")
            if case .resolution(let resolution) = act { XCTAssertNil(resolution.tally) }
        }
    }

    func test_lapsedCloseCarriesProposerTallyToo_U5() {
        let act = CheckVoteCloseAct.forClose(
            outcome: .failed, reason: .expired, viewerRole: .proposer, approvals: 1, needed: 2)
        XCTAssertEqual(
            act,
            .resolution(
                CheckVoteResolution(reason: .expired, proposerTally: .init(approvals: 1, needed: 2))))
    }

    func test_gridBrokenCloseCarriesNoTally_U1() {
        let act = CheckVoteCloseAct.forClose(
            outcome: .cancelled, reason: .gridBroken, viewerRole: .proposer, approvals: 1,
            needed: 2)
        XCTAssertEqual(
            act,
            .resolution(CheckVoteResolution(reason: .gridBroken, proposerTally: nil)),
            "the tally belongs to a failed close alone")
    }

    func test_passedCloseResolvesToChecking_U6() {
        let act = CheckVoteCloseAct.forClose(
            outcome: .passed, reason: nil, viewerRole: .elector, approvals: 2, needed: 2)
        XCTAssertEqual(act, .checking, "the card resolves to Checking… and yields to the wash")
    }

    func test_terminalCloseIsSilent_U1() {
        let act = CheckVoteCloseAct.forClose(
            outcome: .cancelled, reason: .terminal, viewerRole: .proposer, approvals: 1,
            needed: 2)
        XCTAssertEqual(act, CheckVoteAct.none, "completion or abandon supersedes; silence")
    }

    // MARK: - The card's dismissal policy (Wave 15.10 design decision)

    // The wire has no vote-cancel, so a blocking card with no verb could hold its viewer the
    // whole 30 s timebox. The elector's ballot is the exit and their card never dismisses;
    // everyone without a castable ballot (proposer, non-elector, an elector who already
    // voted — a rejoin can land there) can put the card away.
    func test_electorWithOpenBallotCannotDismiss_U2() {
        XCTAssertFalse(CheckVoteCardPolicy.isDismissible(role: .elector, hasOpenBallot: true))
    }

    func test_everyoneWithoutABallotCanDismiss_U2() {
        XCTAssertTrue(CheckVoteCardPolicy.isDismissible(role: .proposer, hasOpenBallot: false))
        XCTAssertTrue(CheckVoteCardPolicy.isDismissible(role: .nonElector, hasOpenBallot: false))
        XCTAssertTrue(
            CheckVoteCardPolicy.isDismissible(role: .elector, hasOpenBallot: false),
            "a rejoin can land an elector who already voted; they are never held")
    }

    // MARK: - Close haptics (U9)

    func test_closeHaptics_D32() {
        XCTAssertEqual(CheckVoteHaptics.forClose(outcome: .passed, reason: nil), .checkVotePassed)
        XCTAssertEqual(
            CheckVoteHaptics.forClose(outcome: .failed, reason: .rejected), .checkVoteFailed)
        XCTAssertEqual(
            CheckVoteHaptics.forClose(outcome: .failed, reason: .expired), .checkVoteFailed)
        XCTAssertEqual(
            CheckVoteHaptics.forClose(outcome: .cancelled, reason: .gridBroken), .checkVoteFailed)
        XCTAssertNil(
            CheckVoteHaptics.forClose(outcome: .cancelled, reason: .terminal),
            "the completion or abandon owns the terminal beat")
    }

    // The landing haptic (Wave 15.10 fix): the success fanfare belongs ONLY to a pass with a
    // real vote standing. Main played .checkVotePassed for every attributed check, a solo
    // check included; a solo check marking your own errors keeps the soft checkLanded thud,
    // as does a bare rollout check.
    func test_soloCheckKeepsTheQuietThud_D32() {
        XCTAssertEqual(
            CheckVoteHaptics.forPuzzleChecked(attributed: true, voteStood: false),
            .checkLanded, "a solo pass is your own act, not a room ceremony")
        XCTAssertEqual(
            CheckVoteHaptics.forPuzzleChecked(attributed: false, voteStood: false),
            .checkLanded)
        XCTAssertEqual(
            CheckVoteHaptics.forPuzzleChecked(attributed: true, voteStood: true),
            .checkVotePassed)
    }

    // MARK: - VoiceOver announcements (U10; main posted none)

    func test_openAnnouncementPerRole_U10() {
        let elector = CheckVoteCardModel.make(vote: vote(), selfUserId: "u2", nameFor: { _ in "Ada" })!
        XCTAssertEqual(
            CheckVoteAnnouncement.opened(model: elector),
            Copy.check.vote.announce.elector(name: "Ada"))
        let proposer = CheckVoteCardModel.make(vote: vote(), selfUserId: "u1", nameFor: { _ in "Ada" })!
        XCTAssertEqual(
            CheckVoteAnnouncement.opened(model: proposer), Copy.check.vote.announce.proposed)
        let reader = CheckVoteCardModel.make(vote: vote(), selfUserId: "u9", nameFor: { _ in "Ada" })!
        XCTAssertEqual(
            CheckVoteAnnouncement.opened(model: reader),
            Copy.check.vote.announce.observer(name: "Ada"), "a non-elector hears no actions offer")
        XCTAssertNotEqual(
            CheckVoteAnnouncement.opened(model: elector), CheckVoteAnnouncement.opened(model: reader))
    }

    // An unknown proposer is its own sentence for both who can vote and who cannot.
    func test_openAnnouncementForAnUnknownProposer_U10() {
        let elector = CheckVoteCardModel.make(vote: vote(), selfUserId: "u2", nameFor: { _ in nil })!
        XCTAssertEqual(
            CheckVoteAnnouncement.opened(model: elector), Copy.check.vote.announce.electorUnknown)
        let reader = CheckVoteCardModel.make(vote: vote(), selfUserId: "u9", nameFor: { _ in nil })!
        XCTAssertEqual(
            CheckVoteAnnouncement.opened(model: reader), Copy.check.vote.announce.observerUnknown)
    }

    func test_closeAnnouncementCarriesTheProposersTally_U10() {
        XCTAssertEqual(
            CheckVoteAnnouncement.closed(
                CheckVoteResolution(reason: .rejected, proposerTally: .init(approvals: 1, needed: 2))),
            Copy.check.vote.announce.closedTally(reason: "rejected", approvals: 1, needed: 2))
        XCTAssertEqual(
            CheckVoteAnnouncement.closed(CheckVoteResolution(reason: .expired, proposerTally: nil)),
            Copy.check.vote.announce.closed(reason: "expired"))
        XCTAssertNotEqual(
            CheckVoteAnnouncement.closed(CheckVoteResolution(reason: .rejected, proposerTally: nil)),
            CheckVoteAnnouncement.closed(CheckVoteResolution(reason: .expired, proposerTally: nil)))
    }

    func test_toFixAnnouncement_U10() {
        XCTAssertEqual(CheckVoteAnnouncement.toFix(3), Copy.check.vote.announce.toFix(count: 3))
    }
}
