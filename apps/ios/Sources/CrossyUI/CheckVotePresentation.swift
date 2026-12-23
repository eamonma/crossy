// The check vote's presentation core (PROTOCOL.md §10, D32; Wave 15.10 card rulings), pure and
// testable, so the exact copy, the viewer's role, the chip states, the solo suppression, the
// close act, the card's dismissal policy, and the announcements are asserted in XCTest without
// a running view. The card, the status capsule, and the hold-to-propose control read this;
// nothing here draws or animates. The words are in copy/check.yaml (the owner-ratified UX
// contract, design/check-vote/UX.md U1, amended 2026-07-18) and read through the generated
// `Copy` accessors; this decides which message each viewer and beat reads.
// CopyRatchetTests fails on an English literal here.

import CrossyCopy
import CrossyProtocol
import CrossyStore
import Foundation

/// The viewer's relation to the open vote (PROTOCOL.md §10, D32): the proposer sees pucks and
/// no verbs (their proposal already approved); an elector who has not voted sees the verbs; a
/// non-elector reads only.
public enum CheckVoteViewerRole: Equatable, Sendable {
    case proposer
    case elector
    case nonElector
}

/// One elector's ballot on the open vote, for the puck's settling (unvoted is dimmed).
public enum ElectorBallot: Equatable, Sendable {
    case approved
    case rejected
    case unvoted

    public var hasVoted: Bool { self != .unvoted }
}

/// One elector puck in electorate (ascending) order: the userId to resolve against the roster
/// identity system, and its ballot for the settle. No count is derived here (the room never
/// sees a tally, U5).
public struct ElectorChip: Equatable, Sendable {
    public let userId: String
    public let ballot: ElectorBallot

    public init(userId: String, ballot: ElectorBallot) {
        self.userId = userId
        self.ballot = ballot
    }
}

/// The card's presentation, derived purely from the open vote and the viewer's identity. The
/// SwiftUI card renders pucks with the app's identity system and the two verbs; this decides
/// what to show and to whom. `shouldPresent` is false for a solo electorate, so the auto-pass
/// never shows chrome for a frame (PROTOCOL.md §10, D32).
public struct CheckVoteCardModel: Equatable, Sendable {
    public let proposerId: String
    /// The proposer's display name, nil when they left the room or have no name: they then
    /// read as a teammate (check.vote.proposalUnknown), never the raw userId.
    public let proposerName: String?
    public let electors: [ElectorChip]
    public let viewerRole: CheckVoteViewerRole
    public let voteSeq: Int

    public init(
        proposerId: String, proposerName: String?, electors: [ElectorChip],
        viewerRole: CheckVoteViewerRole, voteSeq: Int
    ) {
        self.proposerId = proposerId
        self.proposerName = proposerName
        self.electors = electors
        self.viewerRole = viewerRole
        self.voteSeq = voteSeq
    }

    /// The card's headline. The proposer reads the wait, never their own name back (owner
    /// ruling 2026-07-18); everyone else reads the attributed question, or the teammate
    /// sentence when the proposer is unknown.
    public var proposalLine: String {
        if viewerRole == .proposer { return Copy.check.vote.waiting }
        return knownProposerName.map { Copy.check.vote.proposal(name: $0) }
            ?? Copy.check.vote.proposalUnknown
    }

    /// The proposer's name when it can be said: nil for a departed proposer or a blank name.
    var knownProposerName: String? {
        guard let proposerName, !proposerName.isEmpty else { return nil }
        return proposerName
    }

    /// Present the two verbs? Only to an elector who has not yet cast a ballot. The proposer
    /// (pucks, no verbs) and non-electors (read-only) never see them.
    public func showsVerbs(selfUserId: String?) -> Bool {
        guard viewerRole == .elector, let selfUserId else { return false }
        guard let chip = electors.first(where: { $0.userId == selfUserId }) else { return false }
        return !chip.ballot.hasVoted
    }

    /// Build the card model from the store's open vote and the viewer's identity, or nil when
    /// no vote is open. `nameFor` resolves a display name (roster lookup); a missing roster
    /// entry leaves the name nil, read as a teammate, never the raw userId (owner ruling
    /// 2026-07-18).
    public static func make(
        vote: CheckVoteState?, selfUserId: String?, nameFor: (String) -> String?
    ) -> CheckVoteCardModel? {
        guard let vote else { return nil }
        let approvals = Set(vote.approvals)
        let rejections = Set(vote.rejections)
        let electors = vote.electorate.map { id -> ElectorChip in
            let ballot: ElectorBallot =
                approvals.contains(id) ? .approved : rejections.contains(id) ? .rejected : .unvoted
            return ElectorChip(userId: id, ballot: ballot)
        }
        let role: CheckVoteViewerRole = {
            if selfUserId == vote.by { return .proposer }
            if let selfUserId, vote.electorate.contains(selfUserId) { return .elector }
            return .nonElector
        }()
        return CheckVoteCardModel(
            proposerId: vote.by,
            proposerName: nameFor(vote.by),
            electors: electors,
            viewerRole: role,
            voteSeq: vote.openedSeq)
    }

    /// Whether a vote should present the card at all (PROTOCOL.md §10, D32): only a live
    /// multiplayer vote does. A solo electorate auto-passes, so it shows no vote chrome.
    public static func shouldPresent(vote: CheckVoteState?) -> Bool {
        guard let vote else { return false }
        return !vote.isSolo
    }
}

/// A close's resolution as ONE value: the calm line and the proposer-only tally render
/// together or not at all. (Main rendered them through an if/else that shadowed the tally
/// into dead code; making them one struct closes that class of bug.) No counts for the room
/// (only the proposer sees a tally); no clock renders anywhere (the timebox is felt only as
/// the lapse line).
public struct CheckVoteResolution: Equatable, Sendable {
    /// The proposer-only post-fail count: how many voted Check puzzle, and how many it took.
    public struct Tally: Equatable, Sendable {
        public let approvals: Int
        public let needed: Int

        public init(approvals: Int, needed: Int) {
            self.approvals = approvals
            self.needed = needed
        }
    }

    public let reason: CopyCloseReason
    /// Failed closes, the proposer only; nil for the room.
    public let proposerTally: Tally?

    public init(reason: CopyCloseReason, proposerTally: Tally?) {
        self.reason = reason
        self.proposerTally = proposerTally
    }

    /// The one calm line (check.vote.closed).
    public var line: String { Copy.check.vote.closed(reason: reason.rawValue) }

    /// The proposer's "{approvals} of {needed}" (check.vote.tally), nil for the room.
    public var tally: String? {
        proposerTally.map { Copy.check.vote.tally(approvals: $0.approvals, needed: $0.needed) }
    }
}

/// What the vote surface plays after the store's beats, pure so the beat sequence is testable:
/// nothing (idle or terminal-silent), an in-card resolution, the pass's "Checking…" hold, or
/// the landed count.
public enum CheckVoteAct: Equatable, Sendable {
    case none
    /// The close line (and the proposer's tally) standing in the card for the ~2.5 s recess.
    case resolution(CheckVoteResolution)
    /// A pass closed: the card has condensed to the status capsule reading "Checking…" while
    /// the breath and the mark wash play on the board (U6).
    case checking
    /// The reveal's landing: "{n} to fix", last (U6).
    case revealed(Int)
}

/// The close beat's staging (PROTOCOL.md §10; U1, U6, U7): a pass holds "Checking…" awaiting
/// `puzzleChecked`; a fail or lapse stages the one calm line plus the proposer's tally; a
/// grid-broken cancel stages its line alone; a terminal close stages silence.
public enum CheckVoteCloseAct {
    public static func forClose(
        outcome: CheckVoteOutcome, reason: CheckVoteCloseReason?,
        viewerRole: CheckVoteViewerRole, approvals: Int, needed: Int
    ) -> CheckVoteAct {
        if outcome == .passed { return .checking }
        guard let code = CopyCloseReason(outcome: outcome, reason: reason) else {
            return .none  // terminal: completion or abandon supersedes
        }
        let tally =
            viewerRole == .proposer && outcome == .failed
            ? CheckVoteResolution.Tally(approvals: approvals, needed: needed) : nil
        return .resolution(CheckVoteResolution(reason: code, proposerTally: tally))
    }
}

/// The card's dismissal policy (Wave 15.10 design decision, flagged for the owner): the wire
/// has no vote-cancel, so a blocking card with no verb could hold its viewer the whole 30 s
/// timebox. The elector's ballot is the exit and their card never dismisses; everyone without
/// a castable ballot (the proposer, a non-elector, an elector who already voted — a rejoin can
/// land there) may put the card away and return to the board. The vote stays live in the
/// store; the resolution re-presents for its recess.
public enum CheckVoteCardPolicy {
    public static func isDismissible(role: CheckVoteViewerRole, hasOpenBallot: Bool) -> Bool {
        !(role == .elector && hasOpenBallot)
    }
}

/// The haptic a close outcome plays (U9): pass is the success pattern (timed to the mark wash
/// at the call site), fail and lapse are the two soft taps, a terminal cancel is silent (the
/// game moved on and owns its own moment).
public enum CheckVoteHaptics {
    public static func forClose(
        outcome: CheckVoteOutcome, reason: CheckVoteCloseReason?
    ) -> SolveHaptic? {
        switch (outcome, reason) {
        case (.passed, _): return .checkVotePassed
        case (.failed, _): return .checkVoteFailed
        case (.cancelled, .gridBroken): return .checkVoteFailed
        case (.cancelled, .terminal): return nil  // completion/abandon owns the beat
        default: return nil
        }
    }

    /// The haptic for a landing `puzzleChecked` (Wave 15.10 fix): the success fanfare belongs
    /// only to a pass where a REAL vote stood (the U6 ceremony); a solo check marking your own
    /// errors, and a bare rollout check, keep the soft checkLanded thud.
    public static func forPuzzleChecked(attributed: Bool, voteStood: Bool) -> SolveHaptic {
        attributed && voteStood ? .checkVotePassed : .checkLanded
    }
}

/// The VoiceOver announcements (U10): posted politely at the vote's beats so a screen-reader
/// solver hears the room's motion without focus theft. Each beat is one whole message
/// (check.vote.announce); the posting side effect lives with the view.
public enum CheckVoteAnnouncement {
    /// The open announcement, per viewer role: an elector hears the question and that actions
    /// exist; the proposer hears their proposal confirmed; a non-elector hears the question
    /// alone (no actions to offer). An unknown proposer is a teammate.
    public static func opened(model: CheckVoteCardModel) -> String {
        let name = model.knownProposerName
        switch model.viewerRole {
        case .proposer:
            return Copy.check.vote.announce.proposed
        case .elector:
            return name.map { Copy.check.vote.announce.elector(name: $0) }
                ?? Copy.check.vote.announce.electorUnknown
        case .nonElector:
            return name.map { Copy.check.vote.announce.observer(name: $0) }
                ?? Copy.check.vote.announce.observerUnknown
        }
    }

    /// The close announcement: the resolution's line, with the proposer's tally when it
    /// stands.
    public static func closed(_ resolution: CheckVoteResolution) -> String {
        guard let tally = resolution.proposerTally else {
            return Copy.check.vote.announce.closed(reason: resolution.reason.rawValue)
        }
        return Copy.check.vote.announce.closedTally(
            reason: resolution.reason.rawValue, approvals: tally.approvals, needed: tally.needed)
    }

    /// The reveal's landing count.
    public static func toFix(_ count: Int) -> String {
        Copy.check.vote.announce.toFix(count: count)
    }
}
