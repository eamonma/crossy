// The line that says somebody asked (design/solve/ASKING.md A14), whole, in the clue bar's place as a
// call's line is (FLARE.md F11): whoever asked, the clue's words, a press to go there, and a × that is done with
// the clue (A26). It gives the bar back at the next key, so it is paper.

import CrossyCopy
import CrossyDesign
import SwiftUI

extension AskWords {
    /// The first of the names, where there is no room for all of them.
    static func cut(_ names: String, to count: Int) -> String {
        guard names.count > count else { return names }
        return names.prefix(count).trimmingCharacters(in: .whitespaces) + "\u{2026}"
    }
}

struct AskLineView: View {
    let showing: AskLine.Showing
    /// False where the reader is on the clue already.
    let leadsThere: Bool
    let ground: GridGround
    let slotType: SlotTypeScale
    let size: CGSize
    let onPress: () -> Void
    let onDismiss: () -> Void

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var mark: AskMark { AskMark(people: showing.people) }
    private var label: String { showing.clue.spokenName }

    var body: some View {
        HStack(spacing: 0) {
            // At the start of the line: what is small comes up at its end, and a second press on the × is not for that.
            close
            HStack(spacing: 10) {
                AskFaces(mark: mark, diameter: 34)
                VStack(alignment: .leading, spacing: 2) {
                    title
                    words
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.trailing, 12)
            .frame(maxHeight: .infinity)
            .contentShape(Rectangle())
            .onTapGesture { if leadsThere { onPress() } }
        }
        .frame(width: size.width, height: size.height)
        .background {
            Color.clear
                .modifier(NoticePaper(ground: ground, cornerRadius: ChromeLayout.clueSlotCornerRadius))
                .allowsHitTesting(false)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            Text(verbatim: Copy.asking.askedClue(names: mark.names, label: label, clue: showing.clue.text)))
        .modifier(AskLineAction(label: leadsThere ? Copy.asking.goTo(label: label) : nil, perform: onPress))
        .accessibilityAction(named: Text(verbatim: Copy.asking.dismiss.clue(label: label)), onDismiss)
    }

    /// Smaller where it does not fit, and then the names give way, never the clue's number.
    private var title: some View {
        ViewThatFits(in: .horizontal) {
            asked(mark.names, size: slotType.clue)
            asked(mark.names, size: slotType.clue * 0.8)
            ForEach(Array(stride(from: 34, through: 2, by: -2)), id: \.self) { count in
                asked(AskWords.cut(mark.names, to: count), size: slotType.clue * 0.8)
            }
        }
        .foregroundStyle(ink)
    }

    private func asked(_ names: String, size: CGFloat) -> some View {
        Text(verbatim: Copy.asking.asked(names: names, label: label))
            .font(.system(size: size, weight: .semibold))
            .lineLimit(1)
    }

    private var words: some View {
        Text(verbatim: showing.clue.text)
            .font(.system(size: slotType.clue, weight: .regular))
            .foregroundStyle(ground.crewQuiet)
            .lineLimit(1)
    }

    private var close: some View {
        Button(action: onDismiss) {
            Image(systemName: "xmark")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(ground.crewQuiet)
                .frame(width: 44, height: max(44, size.height))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

private struct AskLineAction: ViewModifier {
    let label: String?
    let perform: () -> Void

    func body(content: Content) -> some View {
        if let label {
            content
                .accessibilityAddTraits(.isButton)
                .accessibilityHint(Text(verbatim: label))
                .accessibilityAction { perform() }
        } else {
            content
        }
    }
}
