// A check vote in a room, all of it (PROTOCOL.md sections 6 and 10; design/check-vote/UX.md): asking for one, what this
// person answers, what it comes to, and what of it is felt and said aloud. It hears the store, VoteLayer draws it, and
// the rest of the room asks for its footprint and nothing else.

import CrossyCopy
import CrossyProtocol
import CrossyStore
import Foundation
import Observation
import SwiftUI

/// What the rest of the room has to know of a vote.
struct VoteFootprint: Equatable {
    /// How much of the clue bar's end the small pair of keys takes.
    var barEnd: CGFloat = 0
    /// What the vote came to is to be read in the clue bar. Whether it has the words is ClueBarWords' to say.
    var hasWords = false
    /// The letters are two keys, or are turning into them.
    var hasKeyboard = false
    /// When the marks of a check that passed begin to come in. Nil with none on their way.
    var washStartedAt: TimeInterval?
}

/// What the person's hands are on, which a vote waits for.
struct VoteHands: Equatable {
    /// There are letters on the screen to turn into two keys.
    var hasLetters = true
    /// Half a rebus, the clue list, the fan or the facts.
    var isBusy = false
    var hasVoiceOver = false
}

@MainActor
@Observable
final class RoomVote {
    let keys: VoteKeys
    /// The keyboard's way to the two keys and back.
    let turn: KeyTurn
    /// What the last vote came to, until the person does something in the room.
    private(set) var cameTo: VoteCameTo?
    private var washStartedAt: TimeInterval?
    /// Nil while the room has no place for a vote.
    private var hands: VoteHands?
    /// Less motion: the marks are there at once.
    @ObservationIgnored var isStill = false

    @ObservationIgnored private let store: GameStore
    @ObservationIgnored private let senses: VoteSenses
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void
    @ObservationIgnored private let now: () -> Date
    @ObservationIgnored private var heard: News?
    @ObservationIgnored private var act = CheckVoteAct.none
    /// What is said after `act` by itself.
    @ObservationIgnored private var following: Task<Void, Never>?
    @ObservationIgnored private var cameAt = Date.distantPast
    @ObservationIgnored private var leaving: Task<Void, Never>?

    /// Between the end of a vote that passed and its marks.
    static let breath = 0.6
    /// Longer than any wash (CheckWash).
    static let wash = 0.95
    /// The check comes right after the vote that passed. One that the connection took is not waited for.
    static let checkIsLost = 5.0
    /// Long enough to be read by somebody who was looking.
    static let least = 1.6

    init(
        store: GameStore, senses: VoteSenses = VoteSenses(),
        sleep: @escaping @MainActor (Duration) async throws -> Void = { try await Task.sleep(for: $0) },
        now: @escaping () -> Date = { .now }
    ) {
        (self.store, self.senses, self.sleep, self.now) = (store, senses, sleep, now)
        keys = VoteKeys(senses: senses, sleep: sleep, now: now)
        turn = KeyTurn(sleep: sleep)
        keys.cast = { [store] in store.castCheckVote(voteSeq: $0, approve: $1, commandId: $2) }
    }

    // MARK: - For the rest of the room

    var footprint: VoteFootprint {
        VoteFootprint(
            barEnd: showsPair ? VotePair.width + 6 : 0, hasWords: cameTo != nil, hasKeyboard: wantsKeys,
            washStartedAt: washStartedAt)
    }

    /// A check with nobody else to ask is no vote, and is there at once. Who only watches is not asked.
    var isAlone: Bool { store.participants.count { $0.connected && $0.role != .spectator } <= 1 }

    /// Ask the room to check its puzzle. Answers whether that was asked: a square may have been emptied since the
    /// person could press.
    func propose(over puzzle: GridPuzzle) -> Bool {
        guard store.filledCount == puzzle.playableCellCount else { return false }
        store.checkPuzzle()
        return true
    }

    /// A letter's key was pressed.
    func letterPressed() { turn.press() }

    /// The person did something in the room, and has read what the vote came to, or soon has.
    func personActed() {
        guard let cameTo, !cameTo.isPassing else { return }
        let left = Self.least - now().timeIntervalSince(cameAt)
        guard left > 0 else { return clear() }
        leaving?.cancel()
        leaving = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(left))) != nil, !Task.isCancelled else { return }
            self?.clear()
        }
    }

    // MARK: - For its own view

    var isOpen: Bool { open != nil && keys.isOpen }

    var model: CheckVoteModel? { open.flatMap(model) }

    var people: [Voter] {
        guard let model else { return [] }
        return model.electors.map { one in
            let isMe = one.userId == store.selfUserId
            let own: ElectorBallot? = isMe ? keys.answer.map { $0 ? .approved : .rejected } : nil
            return Voter(
                member: member(one.userId), ballot: own ?? one.ballot, isMe: isMe, isAsker: one.userId == model.proposerId)
        }
    }

    /// The question, or what is said in its place.
    var question: String {
        guard var now = model else { return "" }
        // The reader's own answer is in before the room says it back.
        if keys.answer != nil, let me = store.selfUserId { now = now.answered(by: me) }
        return VoteWords.question(now, word: keys.word, hasAnswered: keys.answer != nil) { member($0).displayName }
    }

    var wantsKeys: Bool {
        // With no letters to turn into two keys, the small pair is the way to answer.
        guard isOpen, let hands, hands.hasLetters else { return false }
        return keys.wantsKeys(isBusy: hands.isBusy, isRested: turn.isRested, hasVoiceOver: hands.hasVoiceOver)
    }

    var showsPair: Bool { isOpen && hands != nil && !wantsKeys }

    /// What the hands are on now. Nil as the room has no place for a vote any more, and what one came to goes with it.
    func told(_ hands: VoteHands?) {
        self.hands = hands
        if hands == nil { clear() }
    }

    // MARK: - From the store

    /// What the store keeps, rather than says as it happens: a snapshot has it too.
    struct News: Equatable {
        let vote: CheckVoteState?
        let welcomes: Int
        let refusal: ErrorMessage?
    }

    var news: News { News(vote: store.checkVote, welcomes: store.welcomes, refusal: store.lastRejection) }

    /// From now on this hears what happens, and nothing else may: the store tells one listener each of these.
    func listen() {
        store.onCheckVoteOpened = { [weak self] in self?.opened($0) }
        store.onCheckVoteCast = { [weak self] in self?.answered($0) }
        store.onCheckVoteClosed = { [weak self] in self?.closed($0, $1) }
        store.onPuzzleChecked = { [weak self] in self?.checked($0) }
        catchUp()
    }

    /// The store has other news: the vote first, then what the connection or the server did to an answer to it.
    func catchUp() {
        let was = heard
        let news = news
        heard = news
        stand()
        if news.welcomes != was?.welcomes { keys.reconnected() }
        if let no = news.refusal, no != was?.refusal { keys.refused(no.code, commandId: no.commandId) }
    }

    private func opened(_ said: CheckVoteOpenedMessage) {
        guard let vote = open else { return }
        let end = OpenVote.end(opened: said.at, expires: said.expiresAt, now: now())
        stand(OpenVote(vote, me: store.selfUserId, end: end), isNew: true)
        senses.feel(.checkVoteOpened)
        if let model = model(vote) { senses.say(CheckVoteAnnouncement.opened(model: model)) }
    }

    private func answered(_ said: CheckVoteCastMessage) {
        // The reader's own was felt as it was given.
        if store.checkVote != nil, said.by != store.selfUserId || keys.mine == nil { senses.feel(.checkVoteBallot) }
        stand()
    }

    /// `vote`: as it stood, with every answer in it.
    private func closed(_ said: CheckVoteClosedMessage, _ vote: CheckVoteState?) {
        stand()
        guard let vote, CheckVoteModel.shouldPresent(vote: vote), let model = model(vote) else { return take(.none) }
        let act = CheckVoteCloseAct.forClose(
            outcome: said.outcome, reason: said.reason, viewerRole: model.viewerRole,
            approvals: vote.approvals.count, needed: vote.needed)
        take(act)
        switch act {
        case .checking:
            // Felt with the marks, and not before.
            senses.say(Copy.check.vote.checking)
            follow(after: Self.checkIsLost) { $0.take(.none) }
        case .resolution(let how):
            if let haptic = CheckVoteHaptics.forClose(outcome: said.outcome, reason: said.reason) {
                senses.feel(haptic)
            }
            senses.say(CheckVoteAnnouncement.closed(how))
        case .none, .revealed: break
        }
    }

    /// The marks are in. After a vote they are hidden for a breath, wash in, and are counted last (U6). A check that
    /// nobody voted on is one thud.
    private func checked(_ said: PuzzleCheckedMessage) {
        guard act == .checking else {
            return senses.feel(CheckVoteHaptics.forPuzzleChecked(attributed: said.by != nil, voteStood: false))
        }
        let count = said.wrongCells.count
        guard !isStill else {
            senses.feel(.checkVotePassed)
            return reveal(count)
        }
        washIn()
        follow(after: Self.breath + Self.wash) { $0.reveal(count) }
    }

    private func reveal(_ count: Int) {
        take(.revealed(count))
        senses.say(CheckVoteAnnouncement.toFix(count))
    }

    private func washIn() {
        let start = now().timeIntervalSinceReferenceDate + Self.breath
        washStartedAt = start
        Task { [weak self, sleep] in
            try? await sleep(.seconds(Self.breath))
            self?.senses.feel(.checkVotePassed)
            try? await sleep(.seconds(Self.wash))
            if self?.washStartedAt == start { self?.washStartedAt = nil }
        }
    }

    // MARK: - What it is

    /// The open vote. One that has nobody else in it is over as it opens, and is nothing to see (PROTOCOL.md section 10).
    private var open: CheckVoteState? { store.checkVote.flatMap { CheckVoteModel.shouldPresent(vote: $0) ? $0 : nil } }

    private func model(_ vote: CheckVoteState) -> CheckVoteModel? {
        CheckVoteModel.make(vote: vote, selfUserId: store.selfUserId) { person($0)?.displayName }
    }

    private func person(_ userId: String) -> Participant? { store.participants.first { $0.userId == userId } }

    /// Somebody who has left since has no name and their own colour.
    private func member(_ userId: String) -> RosterMember {
        person(userId).map { RosterMember($0) }
            ?? RosterMember(
                userId: userId, displayName: Copy.common.someone, wireColor: "", avatarUrl: nil, isHost: false,
                isSpectator: false, connected: true)
    }

    /// The vote as the store has it. One found in a snapshot ends by its own `expiresAt`.
    private func stand() {
        guard let open else { return keys.stand(nil) }
        stand(OpenVote(open, me: store.selfUserId, end: OpenVote.end(expires: open.expiresAt, now: now())))
    }

    private func stand(_ vote: OpenVote, isNew: Bool = false) {
        if vote.id != keys.vote?.id {
            take(.none)
            clear()
        }
        keys.stand(vote, isNew: isNew)
    }

    // MARK: - What it came to

    private func take(_ next: CheckVoteAct) {
        following?.cancel()
        act = next
        guard let words = VoteWords.said(next) else {
            // What it came to stands on. A check that never came back does not.
            if cameTo?.isPassing == true { clear() }
            return
        }
        guard hands != nil else { return }
        leaving?.cancel()
        cameAt = now()
        withAnimation(isStill ? nil : .crossyChrome) { cameTo = words }
    }

    private func follow(after seconds: Double, _ next: @escaping @MainActor (RoomVote) -> Void) {
        following?.cancel()
        following = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(seconds))) != nil, !Task.isCancelled, let self else { return }
            next(self)
        }
    }

    private func clear() {
        leaving?.cancel()
        cameTo = nil
    }
}

/// What a vote hears for as long as the room stands, whatever is drawn of it.
struct VoteListens: ViewModifier {
    let vote: RoomVote
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .onChange(of: reduceMotion, initial: true) { _, isStill in vote.isStill = isStill }
            .onAppear { vote.listen() }
            .onChange(of: vote.news) { vote.catchUp() }
    }
}
