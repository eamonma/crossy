// The check vote on the phone, design/check-vote/UX.md U2 and U8: two keys. The room asks whether to check its
// puzzle, and the keyboard turns into the two answers. The board, the clue and everything over them stay as they
// were.
//
//   The letters come first. Whoever is typing, in the middle of a rebus or in the clue list has a small pair of
//   keys at the end of the clue bar, and the keyboard turns once they rest. A key pressed while the keyboard turns
//   is a letter, and turns it back.
//   Only somebody with an answer to give has their letters taken. Everybody else has the small pair.
//   Your own face sits in the socket between the two keys until you have answered, and falls to Keep solving as
//   the time runs out, which is what saying nothing comes to.
//   Who has answered is seen at once, and how only once you have.
//   What it came to is said by the clue bar, and stays until the person does something in the room.

import CrossyCopy
import CrossyDesign
import CrossyStore
import SwiftUI

extension Animation {
    /// The small pair's arrival: a people surface, so a whisper of life (Motion.Springs).
    static var checkVoteArrival: Animation {
        .spring(
            response: Motion.Springs.votePairResponse,
            dampingFraction: Motion.Springs.votePairDampingFraction)
    }

    /// The faces' settle: people may overshoot (Motion.Springs.celebration*).
    static var checkVoteSettle: Animation {
        .spring(
            response: Motion.Springs.celebrationResponse,
            dampingFraction: Motion.Springs.celebrationDampingFraction)
    }
}

// MARK: - Words

enum VoteWords {
    static func question(_ model: CheckVoteModel, word: VoteKeys.Word?, hasAnswered: Bool, name: (String) -> String)
        -> String
    {
        if let word { return said(word) }
        guard hasAnswered else { return model.question }
        let waiting = model.electors.filter { !$0.ballot.hasVoted }.map { name($0.userId) }
        switch waiting.count {
        case 0: return Copy.check.vote.checking
        case 1: return Copy.check.vote.waitingOne(name: waiting[0])
        case 2: return Copy.check.vote.waitingTwo(first: waiting[0], second: waiting[1])
        default: return Copy.check.vote.waitingMany(count: waiting.count)
        }
    }

    static func said(_ word: VoteKeys.Word) -> String {
        switch word {
        case .given: Copy.check.vote.given
        case .notSent: Copy.check.vote.notSent
        }
    }

    static func said(_ act: CheckVoteAct) -> VoteCameTo? {
        switch act {
        case .none: nil
        case .checking: VoteCameTo(text: Copy.check.vote.checking, isPassing: true)
        case .revealed(let count): VoteCameTo(text: Copy.check.vote.toFix(count: count))
        case .resolution(let how): VoteCameTo(text: how.line, more: how.tally)
        }
    }
}

struct VoteCameTo: Equatable {
    let text: String
    /// How many said check, for whoever asked.
    var more: String?
    /// Another follows it by itself.
    var isPassing = false
}

// MARK: - The vote in the room

struct VoteLayer: View {
    let keys: VoteKeys
    let turn: KeyTurn
    let bar: ClueBarState
    let layout: SolveLayout
    let ground: GridGround
    let model: CheckVoteModel?
    let act: CheckVoteAct
    let me: String?
    /// Half a rebus, the clue list, the fan or the facts are what the hands are on.
    let isBusy: Bool
    let isListOpen: Bool
    let member: (String) -> RosterMember

    /// What the vote was, drawn until the keyboard is back.
    private struct Last {
        let people: [Voter]
        let question: String
    }
    @State private var last: Last?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var hasVoiceOver

    private var people: [Voter] {
        guard let model else { return [] }
        return model.electors.map { one in
            let isMe = one.userId == me
            let own: ElectorBallot? = isMe ? keys.answer.map { $0 ? .approved : .rejected } : nil
            return Voter(
                member: member(one.userId), ballot: own ?? one.ballot, isMe: isMe, isAsker: one.userId == model.proposerId)
        }
    }

    private var question: String {
        guard let model else { return "" }
        var now = model
        // The reader's own answer is in before the room says it back.
        if keys.answer != nil, let me { now = model.answered(by: me) }
        return VoteWords.question(now, word: keys.word, hasAnswered: keys.answer != nil) { member($0).displayName }
    }

    private var wantsKeys: Bool {
        // With no letters to turn into two keys, the small pair is the way to answer.
        layout.hasLetters && keys.wantsKeys(isBusy: isBusy, isRested: turn.isRested, hasVoiceOver: hasVoiceOver)
    }

    private var showsPair: Bool { keys.isOpen && !wantsKeys }

    var body: some View {
        let deck = layout.deck
        let slot = layout.clueSlot
        ZStack {
            TurnedKeys(
                turn: turn, layout: layout, ground: ground, people: keys.isOpen ? people : last?.people ?? [],
                face: keys.face, vote: keys.vote?.id, question: keys.isOpen ? question : last?.question ?? "",
                showsSides: keys.isOpen ? keys.showsSides : true, onLetters: keys.toLetters)
                .frame(width: deck.width, height: deck.height)
                .position(x: deck.midX, y: deck.midY)
            if showsPair {
                VotePair(
                    people: people, ground: ground, height: slot.height - 10, showsSides: keys.showsSides,
                    question: model?.question ?? "", onOpen: keys.open,
                    onAnswer: keys.hasAnswerToGive ? { keys.give($0) } : nil)
                    .position(x: slot.maxX - 5 - VotePair.width / 2, y: slot.midY)
                    .transition(reduceMotion ? .opacity : .scale(scale: 0.5).combined(with: .opacity))
            }
            VoteResult(
                slot: slot, slotType: layout.slotType, ground: ground, act: act, isOpen: keys.isOpen, bar: bar,
                isListOpen: isListOpen)
        }
        .animation(reduceMotion ? .easeOut(duration: 0.18) : .checkVoteArrival, value: showsPair)
        .onChange(of: wantsKeys, initial: true) { _, wants in
            turn.go(toKeys: wants, reduceMotion: reduceMotion)
            if wants { SolveHaptics.shared.prepare() }
        }
        .onChange(of: showsPair, initial: true) { _, shows in bar.standPair(shows ? VotePair.width + 6 : 0) }
        .onChange(of: people) { _, now in if keys.isOpen { last = Last(people: now, question: question) } }
        .onChange(of: keys.word) { _, word in
            guard let word else { return }
            AccessibilityNotification.Announcement(VoteWords.said(word)).post()
        }
        .task(id: keys.vote?.end) { await warn() }
        .onDisappear { bar.standPair(0) }
    }

    /// Whoever does not see a face fall is told.
    private func warn() async {
        guard let end = keys.vote?.end else { return }
        let wait = end.timeIntervalSinceNow - 10
        guard wait > 0 else { return }
        try? await Task.sleep(for: .seconds(wait))
        guard !Task.isCancelled, keys.hasAnswerToGive else { return }
        AccessibilityNotification.Announcement(Copy.check.vote.announce.tenSeconds).post()
    }
}

/// The keyboard at whatever point of the turn it is, and the only view of the vote that is drawn again for
/// each frame of it.
private struct TurnedKeys: View {
    let turn: KeyTurn
    let layout: SolveLayout
    let ground: GridGround
    let people: [Voter]
    let face: VoteFace
    let vote: Int?
    let question: String
    let showsSides: Bool
    let onLetters: (() -> Void)?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var type

    private func part(_ from: Double, _ to: Double) -> Double {
        let t = min(1, max(0, (turn.turned - from) / (to - from)))
        return t * t * (3 - 2 * t)
    }

    var body: some View {
        let p = turn.turned
        if p > 0.001, !people.isEmpty {
            ZStack {
                if !reduceMotion {
                    KeysTurning(
                        turn: turn, layout: layout,
                        two: VoteKeysLayout(
                            people, in: layout.deck.size, isLarge: type.isAccessibilitySize, showsSides: showsSides),
                        ground: ground)
                }
                TwoKeys(
                    people: people, face: face, ground: ground, question: question, size: layout.deck.size,
                    showsSides: showsSides, vote: vote, isLive: p > 0.92, onLetters: onLetters)
                    .opacity(reduceMotion ? p : part(0.7, 0.98))
                    // Until half way the letters are under there and have the touches.
                    .allowsHitTesting(!turn.lettersTakeTouches)
            }
        }
    }
}

// MARK: - What it came to

/// Said by the clue bar in its own glass, and there until the person does something in the room, so that
/// whoever looked away reads it when they look back.
private struct VoteResult: View {
    let slot: CGRect
    let slotType: SlotTypeScale
    let ground: GridGround
    let act: CheckVoteAct
    let isOpen: Bool
    let bar: ClueBarState
    let isListOpen: Bool
    @State private var said: VoteCameTo?
    @State private var since = Date.distantPast
    @State private var going: Task<Void, Never>?
    /// Long enough to be read by somebody who was looking.
    static let least = 1.6
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            if let said, !bar.hasMessage, !isListOpen {
                // The clue's own size and weight, where the clue is.
                HStack(spacing: 10) {
                    Text(verbatim: said.text)
                    if let more = said.more { Text(verbatim: more).foregroundStyle(ground.crewQuiet) }
                    Spacer(minLength: 0)
                }
                .font(.system(size: slotType.clue, weight: .medium))
                .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .padding(.horizontal, ClueSlotContent.horizontalPadding)
                // Clear of an Undo that is small at the end.
                .padding(.trailing, bar.tile + bar.pair)
                .id(said.text)
                .transition(PlaceTurn.transition(reduceMotion))
            }
        }
        .frame(width: slot.width, height: slot.height)
        .position(x: slot.midX, y: slot.midY)
        .animation(reduceMotion ? .easeOut(duration: 0.15) : .crossyChrome, value: said)
        .allowsHitTesting(false)
        .onChange(of: act) { _, act in
            guard let next = VoteWords.said(act) else {
                // What it came to stands on. A check that never came back does not.
                if said?.isPassing == true { clear() }
                return
            }
            going?.cancel()
            (said, since) = (next, Date())
            bar.sayResult(true)
        }
        .onChange(of: bar.acts) { if said?.isPassing == false { leave() } }
        .onChange(of: isOpen) { _, open in if open { clear() } }
        .onDisappear { clear() }
    }

    private func leave() {
        let left = Self.least - Date().timeIntervalSince(since)
        guard left > 0 else { return clear() }
        going?.cancel()
        going = Task {
            try? await Task.sleep(for: .seconds(left))
            if !Task.isCancelled { clear() }
        }
    }

    private func clear() {
        going?.cancel()
        said = nil
        bar.sayResult(false)
    }
}
