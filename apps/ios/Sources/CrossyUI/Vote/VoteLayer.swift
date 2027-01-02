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
    let vote: RoomVote
    let layout: SolveLayout
    let ground: GridGround
    /// Half a rebus, the clue list, the fan or the facts are what the hands are on.
    let isBusy: Bool
    /// The clue bar's words are the vote's (ClueBarWords).
    let hasBar: Bool
    /// What else stands at the bar's end.
    let barEnd: CGFloat
    /// It has something new to say in the bar.
    let onWords: () -> Void

    /// What the vote was, drawn until the keyboard is back.
    private struct Last {
        let people: [Voter]
        let question: String
    }
    @State private var last: Last?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var hasVoiceOver

    private var hands: VoteHands {
        VoteHands(hasLetters: layout.hasLetters, isBusy: isBusy, hasVoiceOver: hasVoiceOver)
    }

    var body: some View {
        let deck = layout.deck
        let slot = layout.clueSlot
        let keys = vote.keys
        let isOpen = vote.isOpen
        let people = vote.people
        let showsPair = vote.showsPair
        ZStack {
            TurnedKeys(
                turn: vote.turn, layout: layout, ground: ground, people: isOpen ? people : last?.people ?? [],
                face: keys.face, vote: keys.vote?.id, question: isOpen ? vote.question : last?.question ?? "",
                showsSides: isOpen ? keys.showsSides : true, onLetters: keys.toLetters)
                .frame(width: deck.width, height: deck.height)
                .position(x: deck.midX, y: deck.midY)
            if showsPair {
                VotePair(
                    people: people, ground: ground, height: slot.height - 10, showsSides: keys.showsSides,
                    question: vote.model?.question ?? "", onOpen: keys.open,
                    onAnswer: keys.hasAnswerToGive ? { keys.give($0) } : nil)
                    .position(x: slot.maxX - 5 - VotePair.width / 2, y: slot.midY)
                    .transition(reduceMotion ? .opacity : .scale(scale: 0.5).combined(with: .opacity))
            }
            VoteResult(
                cameTo: vote.cameTo, hasBar: hasBar, slot: slot, slotType: layout.slotType, ground: ground,
                end: barEnd + vote.footprint.barEnd)
        }
        .animation(reduceMotion ? .easeOut(duration: 0.18) : .checkVoteArrival, value: showsPair)
        .onChange(of: hands, initial: true) { _, hands in vote.told(hands) }
        .onChange(of: vote.wantsKeys, initial: true) { _, wants in
            vote.turn.go(toKeys: wants, reduceMotion: reduceMotion)
            if wants { SolveHaptics.shared.prepare() }
        }
        .onChange(of: people) { _, now in if isOpen { last = Last(people: now, question: vote.question) } }
        .onChange(of: vote.cameTo) { _, words in if words != nil { onWords() } }
        .onDisappear { vote.told(nil) }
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
    let cameTo: VoteCameTo?
    let hasBar: Bool
    let slot: CGRect
    let slotType: SlotTypeScale
    let ground: GridGround
    /// What stands small at the end: an Undo, and the vote's own pair.
    let end: CGFloat
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            if let cameTo, hasBar {
                // The clue's own size and weight, where the clue is.
                HStack(spacing: 10) {
                    Text(verbatim: cameTo.text)
                    if let more = cameTo.more { Text(verbatim: more).foregroundStyle(ground.crewQuiet) }
                    Spacer(minLength: 0)
                }
                .font(.system(size: slotType.clue, weight: .medium))
                .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                .foregroundStyle(Color(rgb: ground.tokens.ink))
                .padding(.horizontal, ClueSlotContent.horizontalPadding)
                .padding(.trailing, end)
                .id(cameTo.text)
                .transition(PlaceTurn.transition(reduceMotion))
            }
        }
        .frame(width: slot.width, height: slot.height)
        .position(x: slot.midX, y: slot.midY)
        .animation(reduceMotion ? .easeOut(duration: 0.15) : .crossyChrome, value: cameTo)
        .allowsHitTesting(false)
    }
}
