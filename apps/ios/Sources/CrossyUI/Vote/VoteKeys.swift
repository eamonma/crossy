// The reader's side of a check vote (PROTOCOL.md section 10), with nothing drawn: whether the keyboard is to be two
// keys, what they have answered, and what the server says of it. A ballot is sent once. It is sent again only where
// a connection that dropped took it with it, which the vote in the next snapshot shows, and the server takes one of
// the two.

import CrossyCopy
import CrossyProtocol
import CrossyStore
import Foundation
import Observation
import SwiftUI

/// The vote that is open, as one reader has it.
struct OpenVote: Equatable {
    /// Its `voteSeq`, which a ballot names.
    let id: Int
    let isAsker: Bool
    /// In the electorate, which never changes while the vote is open.
    let isElector: Bool
    /// The reader's own ballot, as the server has it.
    let ballot: Bool?
    /// When it ends by this phone's clock. Nil where the two clocks do not agree, and then nothing is hurried.
    var end: Date?

    init(id: Int, isAsker: Bool = false, isElector: Bool = true, ballot: Bool? = nil, end: Date? = nil) {
        (self.id, self.isAsker, self.isElector, self.ballot, self.end) = (id, isAsker, isElector, ballot, end)
    }

    init(_ vote: CheckVoteState, me: String?, end: Date?) {
        self.init(
            id: vote.openedSeq, isAsker: vote.by == me, isElector: me.map(vote.electorate.contains) ?? false,
            ballot: me.flatMap { vote.approvals.contains($0) ? true : vote.rejections.contains($0) ? false : nil },
            end: end)
    }

    /// The end of a vote that has just opened. Both times are the server's, so what is between them is right on any
    /// phone's clock.
    @MainActor static func end(opened at: String, expires: String, now: Date) -> Date? {
        guard let from = WireTime.milliseconds(at), let to = WireTime.milliseconds(expires), to > from else { return nil }
        return now.addingTimeInterval(min(GameStore.checkVoteTTLSeconds, Double(to - from) / 1000))
    }

    /// The end of a vote a snapshot had. A phone whose clock is wrong would have it over, or longer than any vote is.
    @MainActor static func end(expires: String, now: Date) -> Date? {
        guard let to = WireTime.milliseconds(expires) else { return nil }
        let left = Double(to) / 1000 - now.timeIntervalSince1970
        return left > 0.5 && left <= GameStore.checkVoteTTLSeconds + 1 ? now.addingTimeInterval(left) : nil
    }
}

/// What a vote does to the hand and says aloud. A test feels and listens instead.
struct VoteSenses {
    var feel: @MainActor (SolveHaptic) -> Void = { SolveHaptics.shared.play($0) }
    var say: @MainActor (String) -> Void = { AccessibilityNotification.Announcement($0).post() }
}

@MainActor
@Observable
final class VoteKeys {
    /// What the question's line says in place of the question.
    enum Word { case given, notSent }

    private(set) var vote: OpenVote? { didSet { if vote?.end != oldValue?.end { warnBeforeTheEnd() } } }
    /// Given here, and not yet said back by the room.
    private(set) var mine: Bool?
    /// The keys stay a moment to be seen: everybody goes to their side, or the asker's face to theirs.
    private(set) var lingers = false
    /// The small pair was pressed, or the way back to the letters was.
    private(set) var isOpened = false
    private(set) var isPutAway = false
    private(set) var word: Word? { didSet { if let word, word != oldValue { senses.say(VoteWords.said(word)) } } }
    /// The server does not take a ballot from this person.
    private(set) var isShutOut = false

    /// The face outlives the keys: they can come back to it.
    let face = VoteFace()
    /// Sends one ballot. The command's id comes back in a refusal.
    @ObservationIgnored var cast: (_ vote: Int, _ approve: Bool, _ commandId: String) -> Void = { _, _, _ in }
    @ObservationIgnored private var sent: String?
    @ObservationIgnored private var lingering: Task<Void, Never>?
    @ObservationIgnored private var wording: Task<Void, Never>?
    @ObservationIgnored private var warning: Task<Void, Never>?
    @ObservationIgnored private let senses: VoteSenses
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void
    @ObservationIgnored private let now: () -> Date
    @ObservationIgnored private let newId: () -> String

    static let askerSees = 1.8
    static let answerSees = 1.7
    static let wordStands = 1.7

    init(
        senses: VoteSenses = VoteSenses(), sleep: (@MainActor (Duration) async throws -> Void)? = nil,
        now: @escaping () -> Date = { .now }, newId: @escaping () -> String = { UUID().uuidString.lowercased() }
    ) {
        self.senses = senses
        self.sleep = sleep ?? { try await Task.sleep(for: $0) }
        self.now = now
        self.newId = newId
        face.onAnswer = { [weak self] in self?.give($0) }
        face.onTried = { [weak self] in self?.say(.given) }
    }

    var isOpen: Bool { vote != nil }
    /// What the reader answered, the server's word before their own.
    var answer: Bool? { vote.flatMap { $0.ballot } ?? mine }
    var hasAnswerToGive: Bool { vote?.isElector == true && !isShutOut && answer == nil }
    /// How anybody answered is seen by whoever has answered, and by whoever cannot.
    var showsSides: Bool { !hasAnswerToGive }

    // MARK: - The vote

    /// The vote as it is now. `isNew`: it opened just now, and was not found in a snapshot.
    func stand(_ next: OpenVote?, isNew: Bool = false) {
        guard let next else {
            guard vote != nil else { return }
            vote = nil
            rest()
            return face.stop()
        }
        guard next.id == vote?.id else { return begin(next, isNew: isNew) }
        let had = answer
        let end = vote?.end
        vote = next
        // When it ends was known better as it opened.
        if let end { vote?.end = end }
        // Answered on another device, or not as it was here.
        if let theirs = next.ballot, theirs != had { settle(on: theirs) }
    }

    private func begin(_ next: OpenVote, isNew: Bool) {
        rest()
        vote = next
        face.stop()
        face.begin(counted: next.ballot.map { $0 ? .check : .keep }, end: next.end)
        if isNew, next.isAsker { linger(Self.askerSees) }
    }

    /// Whoever does not see a face fall is told.
    private func warnBeforeTheEnd() {
        warning?.cancel()
        guard let end = vote?.end else { return }
        let wait = end.timeIntervalSince(now()) - 10
        guard wait > 0 else { return }
        warning = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(wait))) != nil, !Task.isCancelled, let self, hasAnswerToGive else { return }
            senses.say(Copy.check.vote.announce.tenSeconds)
        }
    }

    private func rest() {
        lingering?.cancel()
        wording?.cancel()
        (mine, sent, word) = (nil, nil, nil)
        (lingers, isOpened, isPutAway, isShutOut) = (false, false, false, false)
    }

    // MARK: - The answer

    /// The one answer. Whatever gives it, nothing gives another.
    func give(_ check: Bool) {
        guard let vote, hasAnswerToGive else { return }
        settle(on: check)
        mine = check
        send(check, to: vote)
        senses.feel(.checkVoteBallot)
    }

    private func settle(on check: Bool) {
        face.take(check)
        word = nil
        isOpened = false
        linger(Self.answerSees)
    }

    private func send(_ check: Bool, to vote: OpenVote) {
        let id = newId()
        sent = id
        cast(vote.id, check, id)
    }

    /// The connection is back, with the vote as the server has it. A ballot it does not have was lost on the way.
    func reconnected() {
        guard let vote, vote.ballot == nil, let mine, !isShutOut else { return }
        send(mine, to: vote)
    }

    /// The server said no to a command.
    func refused(_ code: ErrorCode, commandId: String?) {
        guard let commandId, commandId == sent, vote != nil else { return }
        sent = nil
        switch code {
        // One of the reader's is there already, and the room says which.
        case .alreadyVoted: break
        // It has just ended, and that is said next.
        case .noVoteOpen, .gameNotOngoing: break
        case .notElector, .roleForbidden:
            (mine, isShutOut) = (nil, true)
            face.take(nil)
        default:
            mine = nil
            lingers = false
            face.take(nil)
            say(.notSent)
        }
    }

    // MARK: - The keyboard

    /// Whether the keyboard is to be two keys now. `isBusy`: half a rebus, the clue list, the fan or the facts are
    /// what the hands are on.
    func wantsKeys(isBusy: Bool, isRested: Bool, hasVoiceOver: Bool) -> Bool {
        guard let vote else { return false }
        // Never from under a finger, or from under an answer that is on its way.
        if face.isBusy { return true }
        if isPutAway { return false }
        if isOpened { return true }
        // A screen reader's hands are not moved: the small pair is there, with both answers on it.
        guard !isBusy, !hasVoiceOver else { return false }
        return hasAnswerToGive ? isRested : vote.isElector && lingers
    }

    /// The small pair was pressed.
    func open() { (isPutAway, isOpened) = (false, true) }

    /// Back to the letters. Whoever still owes an answer has this only if they came to the keys themselves.
    var toLetters: (() -> Void)? {
        guard !hasAnswerToGive || isOpened else { return nil }
        return { [weak self] in
            guard let self else { return }
            (isPutAway, isOpened, lingers) = (true, false, false)
        }
    }

    private func say(_ word: Word) {
        self.word = word
        if word == .given { linger(Self.wordStands) }
        wording?.cancel()
        wording = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(Self.wordStands))) != nil, !Task.isCancelled else { return }
            self?.word = nil
        }
    }

    private func linger(_ seconds: Double) {
        lingers = true
        lingering?.cancel()
        lingering = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(seconds))) != nil, !Task.isCancelled else { return }
            self?.lingers = false
        }
    }
}
