// The line that says somebody asked (design/solve/ASKING.md A14), in the clue bar's place as a call's line
// is (FLARE.md F11): whoever asked, the clue's words, a press to go there and the way back. It passes, so
// it is paper.

import CrossyCopy
import CrossyDesign
import SwiftUI

struct AskLineView: View {
    let showing: AskLine.Showing
    let action: AskLine.Action
    /// The way back, by the name of the word the reader left.
    let backTo: String?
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
            HStack(spacing: 10) {
                AskFaces(mark: mark, diameter: 34)
                VStack(alignment: .leading, spacing: 2) {
                    title
                    second
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.leading, 12)
            .frame(maxHeight: .infinity)
            .contentShape(Rectangle())
            .onTapGesture { if action != .none { onPress() } }
            close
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
        .modifier(AskLineAction(label: spokenAction, perform: onPress))
        .accessibilityAction(named: Text(verbatim: Copy.room.flare.dismiss), onDismiss)
    }

    private var title: some View {
        Text(verbatim: Copy.asking.asked(names: mark.names, label: label))
            .font(.system(size: slotType.clue, weight: .semibold))
            .foregroundStyle(ink)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
    }

    @ViewBuilder private var second: some View {
        if case .back = action, let backTo {
            HStack(spacing: 6) {
                Image(systemName: "arrow.uturn.backward")
                    .font(.system(size: slotType.tag, weight: .semibold))
                Text(verbatim: backTo)
                    .font(.system(size: slotType.clue, weight: .medium))
                    .lineLimit(1)
            }
            .foregroundStyle(ink)
        } else {
            Text(verbatim: showing.clue.text)
                .font(.system(size: slotType.clue, weight: .regular))
                .foregroundStyle(ground.crewQuiet)
                .lineLimit(1)
        }
    }

    private var spokenAction: String? {
        switch action {
        case .go: return Copy.asking.goTo(label: label)
        case .back: return backTo
        case .none: return nil
        }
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
