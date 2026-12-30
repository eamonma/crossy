// The vote for whoever has the letters (VoteLayer.swift): the two keys, small, at the end of the clue bar.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The two keys at the end of the clue bar, for whoever has the letters: with the reader's own face between
/// them while they have an answer to give, and with everybody's colour on their side after it.
struct VotePair: View {
    static let width: CGFloat = 64
    let people: [Voter]
    let ground: GridGround
    let height: CGFloat
    let showsSides: Bool
    let question: String
    let onOpen: () -> Void
    /// Both answers by name, for a screen reader. Nil once given.
    let onAnswer: ((Bool) -> Void)?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var waits: Voter? { people.first { $0.isMe && !$0.ballot.hasVoted } }

    var body: some View {
        Button(action: onOpen) {
            ZStack {
                HStack(spacing: 3) {
                    side(.rejected)
                    side(.approved)
                }
                if let waits {
                    RosterPuckView(member: VoteFaces.present(waits.member), ground: ground, diameter: 26)
                }
            }
            .padding(4)
            .frame(width: Self.width, height: height)
            .background {
                RoundedRectangle(cornerRadius: 15, style: .continuous).fill(ink.opacity(ground.isDark ? 0.14 : 0.08))
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .accessibilityLabel(Text(verbatim: question))
        .accessibilityHint(Text(verbatim: Copy.check.vote.pairHint))
        .modifier(VotePairActions(onAnswer: onAnswer))
    }

    private func side(_ ballot: ElectorBallot) -> some View {
        let here = showsSides ? people.filter { $0.ballot == ballot } : []
        let across = here.count > 6 ? 3 : 2
        let dot: CGFloat = here.count > 6 ? 6 : 8
        return RoundedRectangle(cornerRadius: 9, style: .continuous)
            .fill(Color(rgb: ground.keyPaper.fill))
            .overlay(RoundedRectangle(cornerRadius: 9, style: .continuous).stroke(ink.opacity(0.16), lineWidth: 1))
            .overlay {
                LazyVGrid(columns: Array(repeating: GridItem(.fixed(dot), spacing: 2), count: min(across, max(1, here.count))), spacing: 2) {
                    ForEach(here) { one in
                        Circle().fill(Color(rgb: ground.rosterColor(one.member.identity))).frame(width: dot, height: dot)
                            .transition(reduceMotion ? .opacity : .scale.combined(with: .opacity))
                    }
                }
                .animation(reduceMotion ? .easeOut(duration: 0.18) : .checkVoteSettle, value: here)
            }
    }
}

private struct VotePairActions: ViewModifier {
    let onAnswer: ((Bool) -> Void)?
    func body(content: Content) -> some View {
        if let onAnswer {
            content
                .accessibilityAction(named: Text(verbatim: Copy.check.vote.checkIt)) { onAnswer(true) }
                .accessibilityAction(named: Text(verbatim: Copy.check.vote.keepSolving)) { onAnswer(false) }
        } else {
            content
        }
    }
}
