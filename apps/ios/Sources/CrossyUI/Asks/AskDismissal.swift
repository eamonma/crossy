// Being done with a clue somebody asked about (design/solve/ASKING.md A26): what is held between the press and
// the moment the server hears, and the room's one line with Undo beside it.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

enum AskDismissal {
    /// How long Undo stands.
    static let undoSeconds: Double = 8

    /// The newest ask about each clue, which is what the server is told.
    static func latest(_ asks: [ClueAsk]) -> [ClueName: String] {
        asks.reduce(into: [:]) { all, ask in
            let had = all[ask.clue].flatMap(WireTime.milliseconds) ?? .min
            if (WireTime.milliseconds(ask.askedAt) ?? .min) >= had { all[ask.clue] = ask.askedAt }
        }
    }
}

extension AskWords {
    /// What the line says of what was dismissed.
    static func dismissed(_ clues: [ClueName]) -> String {
        guard clues.count == 1 else { return Copy.asking.dismiss.doneMany(count: clues.count) }
        return Copy.asking.dismiss.done(label: label(clues[0]))
    }
}

/// The room's line, with Undo. A finger or the focus on it stops its time, and a swipe puts it away.
struct UndoLine: View {
    let text: String
    let ground: GridGround
    /// Undo stands where it stood, and does nothing more.
    var isLate = false
    let onHeld: (Bool) -> Void
    let onUndo: () -> Void
    let onAway: () -> Void
    @AccessibilityFocusState private var isFocused: Bool
    @State private var isTouched = false
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.noticeFont) private var font

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        // Beside Undo the largest letters have no room for a whole word.
        let stack =
            type.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0)) : AnyLayout(HStackLayout(spacing: 4))
        stack {
            Text(verbatim: text)
                .font(font)
                .monospacedDigit()
                .fixedSize(horizontal: false, vertical: true)
                .padding(.vertical, 6)
            Button(action: onUndo) {
                Text(verbatim: Copy.asking.dismiss.undo)
                    .font(font)
                    .underline()
                    .padding(.horizontal, type.isAccessibilitySize ? 0 : 14)
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(isLate)
            .accessibilityFocused($isFocused)
            .accessibilityHint(Text(verbatim: text))
        }
        .foregroundStyle(ink)
        .padding(.leading, 18)
        .padding(.trailing, type.isAccessibilitySize ? 18 : 4)
        .padding(.vertical, type.isAccessibilitySize ? 12 : 0)
        .modifier(NoticePaper(ground: ground, cornerRadius: 20))
        .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .crewSwipeAway(onHeld: { isTouched = $0 }, onAway)
        .onChange(of: isTouched) { _, on in onHeld(on || isFocused) }
        .onChange(of: isFocused) { _, on in onHeld(on || isTouched) }
        .accessibilityElement(children: .contain)
    }
}
