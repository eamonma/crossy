// The faces of an ask: whoever asked, on the clue (design/solve/ASKING.md A11, A12), and whoever can be
// asked. A person comes before a word here, in their own colour, and nobody is drawn fainter than anybody
// else.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// Up to three faces leaning on each other, the latest in front, and then a number.
struct AskFaces: View {
    /// How far each face goes under the one before, and the number's size, as parts of a face.
    nonisolated static let lean: CGFloat = 0.32
    nonisolated static let number: CGFloat = 0.55

    let mark: AskMark
    let diameter: CGFloat
    @Environment(\.gridGround) private var ground

    nonisolated static func width(of mark: AskMark, diameter: CGFloat) -> CGFloat {
        let faces = diameter * (1 + CGFloat(mark.shown.count - 1) * (1 - lean))
        guard mark.more > 0 else { return faces }
        return faces + 4 + ClueSlotMeasure.labelWidth(Copy.room.overflow(count: mark.more), size: diameter * number)
    }

    var body: some View {
        HStack(spacing: 4) {
            HStack(spacing: -diameter * Self.lean) {
                ForEach(Array(mark.shown.enumerated()), id: \.element.userId) { index, person in
                    RosterPuckView(member: person, ground: ground, diameter: diameter)
                        .zIndex(Double(-index))
                }
            }
            if mark.more > 0 {
                Text(verbatim: Copy.room.overflow(count: mark.more))
                    .font(.system(size: diameter * Self.number, weight: .semibold))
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

/// The way to be done with a marked clue in the list (A26): a × at the row's end, the mark swiped off to the
/// side, and by name for VoiceOver.
struct AskRowClose: ViewModifier {
    static let width: CGFloat = 44

    let clue: ClueEntry
    let isMarked: Bool
    @Binding var x: CGFloat
    let onDismiss: () -> Void

    func body(content: Content) -> some View {
        if isMarked {
            content
                .accessibilityAction(
                    named: Text(verbatim: Copy.asking.dismiss.clue(label: clue.spokenName)), onDismiss
                )
                .overlay(alignment: .bottomTrailing) {
                    CrewCloseButton(label: Copy.asking.dismiss.clue(label: clue.spokenName), action: onDismiss)
                        .padding(.trailing, 8)
                        // The row has it by name.
                        .accessibilityHidden(true)
                }
                .crewSwipeOff($x) {
                    onDismiss()
                    x = 0
                }
        } else {
            content
        }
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
