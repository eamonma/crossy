// The faces of an ask: whoever asked, on the clue (design/solve/ASKING.md A11, A12), and whoever can be
// asked. A person comes before a word here, in their own colour, and nobody is drawn fainter than anybody
// else.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// Up to three faces leaning on each other, the latest in front, and then a number.
struct AskFaces: View {
    let mark: AskMark
    let diameter: CGFloat
    @Environment(\.gridGround) private var ground

    var body: some View {
        HStack(spacing: 4) {
            HStack(spacing: -diameter * 0.32) {
                ForEach(Array(mark.shown.enumerated()), id: \.element.userId) { index, person in
                    RosterPuckView(member: person, ground: ground, diameter: diameter)
                        .zIndex(Double(-index))
                }
            }
            if mark.more > 0 {
                Text(verbatim: Copy.room.overflow(count: mark.more))
                    .font(.system(size: diameter * 0.55, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(ground.crewQuiet)
            }
        }
        .accessibilityHidden(true)
    }
}

/// On the clue's row in the list, under its words: the face, and who it is.
struct AskRowNote: View {
    let mark: AskMark
    @Environment(\.gridGround) private var ground

    var body: some View {
        HStack(spacing: 7) {
            AskFaces(mark: mark, diameter: 20)
            Text(verbatim: Copy.asking.tag(names: mark.names))
                .font(.system(size: 13, weight: .medium))
                .foregroundStyle(ground.crewQuiet)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
        }
        .padding(.top, 5)
        .accessibilityHidden(true)
    }
}

/// On the clue bar: whoever asked leans on its top edge, clear of the clue's words.
struct AskBarMark: View {
    static let diameter: CGFloat = 24

    let mark: AskMark
    let clue: ClueEntry
    @Environment(\.gridGround) private var ground

    var body: some View {
        AskFaces(mark: mark, diameter: Self.diameter)
            .padding(.trailing, mark.more > 0 ? 7 : 0)
            .background {
                // The number needs paper of its own over the board.
                if mark.more > 0 {
                    Capsule().fill(Color(rgb: ground.noticeFill))
                }
            }
            .shadow(color: .black.opacity(ground.isDark ? 0.4 : 0.16), radius: 3, y: 1)
            .allowsHitTesting(false)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(
                Text(verbatim: Copy.asking.asked(names: mark.names, label: clue.spokenName)))
    }
}
